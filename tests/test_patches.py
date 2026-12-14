"""Patches: every step looks at the whole canvas once, and at a few close-up squares of it, each
compared with the same square of the target."""

import base64
import io
import math

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient
from PIL import Image

from cppn_maker.app.server import create_app
from cppn_maker.app.session import CommandError, Session
from cppn_maker.composite.compositor import composite_region
from cppn_maker.document.model import Canvas
from cppn_maker.net.coords import canvas_region, pixel_size, region_grid
from cppn_maker.train import losses as L
from cppn_maker.train import sampling as S

CANVAS = Canvas(300, 200)


def _png(arr):
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()


def _place_png(w=600, h=400):
    """Red says how far across the canvas a pixel is, green how far down: a patch of it gives away where it was cut."""
    y, x = np.mgrid[0:h, 0:w]
    return _png(np.stack([x * 255 // (w - 1), y * 255 // (h - 1), np.full_like(x, 128)], -1).astype(np.uint8))


def _corner_png(w=150, h=100):
    y, x = np.mgrid[0:h, 0:w]
    arr = np.zeros((h, w, 4), np.uint8)
    arr[..., 0], arr[..., 1], arr[..., 2] = x * 255 // w, y * 255 // h, 128
    arr[h // 2 + 10 : h - 5, w // 2 + 10 : w - 10, 3] = 255
    return _png(arr)


@pytest.fixture
def session(device, tmp_path):
    s = Session(device, tmp_path / "work", tmp_path / "home", seed=4)
    layer = s.doc.layers[0].id
    s.apply({"op": "set_canvas", "props": {"width_px": 300, "height_px": 200}})
    s.apply({"op": "set_net", "id": layer, "props": {"widths": [32, 16], "z_dim": 4}})
    return s


def _setup(s, png, objective=None, **props):
    layer = s.doc.layers[0].id
    asset = s.import_asset(png, "target.png")["id"]
    objectives = [{"id": "img", "kind": "image", "asset": asset, **(objective or {})}]
    s.apply({"op": "set_train", "id": layer, "props": {"resolution": 64, "sampling": "patches", "patches": 5, "patch_size": 32, "objectives": objectives, **props}})
    return layer, asset


def _train(s, png, steps=2, objective=None, **props):
    layer, asset = _setup(s, png, objective, **props)
    s.train_start(layer)
    s.train_run(60.0, until_step=steps)
    assert s.trainer.message is None, s.trainer.message
    return s.trainer, asset


# ------------------------------------------------------------------ cutting patches


def test_a_patch_is_an_even_square_of_pixels_about_its_centre(device):
    region = canvas_region(CANVAS, 300, 200)
    centres = torch.tensor([[0.0, 0.0], [0.5, -0.25]], device=device)
    points, boxes = S.patches(region, centres, 16, 0.01)
    assert points.shape == (2, 16, 16, 2) and boxes.shape == (2, 4)
    assert torch.allclose(points[1].mean(dim=(0, 1)), centres[1], atol=1e-6)
    assert torch.allclose(points[0, 0, 1] - points[0, 0, 0], torch.tensor([0.01, 0.0], device=device), atol=1e-7)
    assert torch.allclose(points[0, 1, 0] - points[0, 0, 0], torch.tensor([0.0, 0.01], device=device), atol=1e-7)
    assert boxes[1].tolist() == pytest.approx([0.42, -0.33, 0.58, -0.17], abs=1e-6)


def test_patches_stay_inside_the_area_they_are_cut_from(device):
    region = canvas_region(CANVAS, 300, 200)  # x from -1.5 to 1.5, y from -1 to 1
    centres = torch.tensor([[-1.5, -1.0], [1.49, 0.99], [0.0, 0.0]], device=device)
    _, boxes = S.patches(region, centres, 20, 0.02)
    assert boxes[0].tolist() == pytest.approx([-1.5, -1.0, -1.1, -0.6], abs=1e-6)
    assert boxes[1].tolist() == pytest.approx([1.1, 0.6, 1.5, 1.0], abs=1e-6)
    # a patch wider than the area sits on its middle
    _, wide = S.patches(region, centres[2:], 20, 0.2)
    assert wide[0].tolist() == pytest.approx([-2.0, -2.0, 2.0, 2.0], abs=1e-6)


def test_document_positions_map_back_onto_a_grid(device):
    region = canvas_region(CANVAS, 30, 20)
    positions = torch.rand(50, 2, device=device) * torch.tensor([30.0, 20.0], device=device)
    assert torch.allclose(S.to_grid(region, S.to_document(region, positions)), positions, atol=1e-4)
    assert torch.allclose(S.to_grid(region, region_grid(region, device)[3, 7][None]), torch.tensor([[7.5, 3.5]], device=device), atol=1e-4)


def test_a_coarser_patch_reads_a_coarser_copy_of_the_target(device):
    planes = torch.rand(64, 96, 5, device=device)
    levels = S.pyramid(planes, 3)
    assert [tuple(p.shape) for p in levels] == [(64, 96, 5), (32, 48, 5), (16, 24, 5)]
    assert torch.allclose(levels[1][0, 0], planes[:2, :2].mean(dim=(0, 1)), atol=1e-6)
    assert [S.level(ratio, 3) for ratio in (0.3, 1.0, 1.9, 2.0, 3.9, 4.0, 50.0)] == [0, 0, 0, 1, 1, 2, 2]


# ------------------------------------------------------------------ training on patches


def test_each_patch_is_compared_with_the_same_square_of_the_target(session):
    trainer, _ = _train(session, _place_png(), patch_zoom=4.0)
    look = trainer.look
    assert look["target"].shape[:3] == (5, 32, 32) and look["made"].shape == (5, 32, 32, 4)
    aspect = 1.5
    for k in range(5):
        x0, y0, x1, y1 = look["boxes"][k].tolist()
        across, down = ((x0 + x1) / 2 + aspect) / (2 * aspect), ((y0 + y1) / 2 + 1) / 2
        seen = look["target"][k, ..., :3].mean(dim=(0, 1)).tolist()
        assert seen[0] == pytest.approx(across, abs=0.02) and seen[1] == pytest.approx(down, abs=0.02)
    # and what the layer made there was asked of the network at those very places
    assert look["step"] == trainer.step


def test_patches_look_closer_than_the_grid_by_up_to_the_closest_look(session):
    trainer, _ = _train(session, _place_png(), steps=1, patch_zoom=6.0)
    grid_px = pixel_size(canvas_region(session.doc.canvas, 64, 43))
    zooms = []
    for step in range(2, 14):
        session.train_run(60.0, until_step=step)
        x0, _, x1, _ = trainer.look["boxes"][0].tolist()
        zooms.append(grid_px / ((x1 - x0) / 32))
        assert trainer.look["zoom"] == pytest.approx(zooms[-1], rel=1e-3)
    assert min(zooms) >= 1.5 - 1e-6 and max(zooms) <= 6.0 + 1e-6
    assert max(zooms) / min(zooms) > 1.3  # the closeness changes from step to step


def test_the_whole_canvas_is_still_looked_at_every_step(session):
    trainer, _ = _train(session, _place_png())
    assert trainer._slice["region"] == canvas_region(session.doc.canvas, 64, 43)


def test_patches_are_cut_where_the_target_is(session):
    trainer, _ = _train(session, _corner_png(), patches=12, patch_size=16, patch_zoom=8.0)
    boxes = trainer.look["boxes"]
    assert float(boxes[:, 0].min()) > -0.1 and float(boxes[:, 1].min()) > -0.1  # the lower right of the canvas


def test_training_on_patches_brings_the_layer_toward_the_target(session):
    def error():
        target = L.fit_target(session.ctx.assets, asset, 60, 40, "cover", session.device)
        picture = composite_region(session.doc, canvas_region(session.doc.canvas, 60, 40), session.ctx)
        return float(((picture[..., :3] - target[..., :3]) ** 2).mean())

    layer, asset = _setup(session, _place_png(), lr=5e-3)
    session.train_start(layer)
    session.train_run(60.0, until_step=1)
    before = error()
    session.train_run(60.0, until_step=150)
    assert session.trainer.message is None, session.trainer.message
    assert error() < before * 0.6


def test_goals_that_compare_whole_pictures_train_on_patches_too(session):
    layer, asset = _setup(session, _place_png())
    objectives = [
        {"id": "structure", "kind": "image", "asset": asset, "metric": "ssim"},
        {"id": "layout", "kind": "image", "asset": asset, "detail": 0.25},
        {"id": "spectrum", "kind": "spectral", "spectrum": "slope"},
        {"id": "weights", "kind": "anchor"},
    ]
    session.apply({"op": "set_train", "id": layer, "props": {"objectives": objectives}})
    session.train_start(layer)
    session.train_run(60.0, until_step=3)
    assert session.trainer.message is None, session.trainer.message
    assert set(session.trainer.last["objectives"]) == {"structure", "layout", "spectrum", "weights"}
    assert session.trainer.look["target"].shape[0] == 5


def test_without_a_picture_goal_patches_is_the_plain_grid(session):
    layer = session.doc.layers[0].id
    session.apply({"op": "set_train", "id": layer, "props": {"resolution": 64, "sampling": "patches", "objectives": [{"id": "spectrum", "kind": "spectral", "spectrum": "slope"}]}})
    session.train_start(layer)
    session.train_run(60.0, until_step=2)
    assert session.trainer.message is None and session.trainer.look is None


@pytest.mark.parametrize("props", [{"patches": 0}, {"patches": 65}, {"patches": 2.5}, {"patch_size": 8}, {"patch_size": 300}, {"patch_zoom": 1.0}, {"patch_zoom": 64.0}])
def test_patch_settings_are_checked(session, props):
    with pytest.raises(CommandError):
        session.apply({"op": "set_train", "id": session.doc.layers[0].id, "props": props})


# ------------------------------------------------------------------ showing the patches


def _sheet(data):
    head, _, body = data["sheet"].partition(",")
    assert head == "data:image/png;base64"
    return Image.open(io.BytesIO(base64.b64decode(body)))


def test_the_patches_of_a_layer_that_is_not_training_are_an_example_of_its_targets(session):
    layer, _ = _setup(session, _place_png())
    data = session.training_patches(layer)
    assert data["count"] == 5 and data["size"] == 32 and data["rows"] == 1 and data["step"] is None
    assert _sheet(data).size == (5 * 32, 32)
    assert len(data["boxes"]) == 5 and all(0 <= v <= 1 for box in data["boxes"] for v in box)
    # the picture of each patch is the target at its box
    sheet = np.asarray(_sheet(data).convert("RGB")) / 255
    for k, (x0, y0, x1, y1) in enumerate(data["boxes"]):
        seen = sheet[:, k * 32 : (k + 1) * 32].mean(axis=(0, 1))
        assert seen[0] == pytest.approx((x0 + x1) / 2, abs=0.03) and seen[1] == pytest.approx((y0 + y1) / 2, abs=0.03)


def test_the_patches_of_a_layer_in_training_are_the_ones_its_last_step_used(session):
    trainer, _ = _train(session, _place_png(), steps=3)
    data = session.training_patches(session.doc.layers[0].id)
    assert data["step"] == 3 and data["rows"] == 2 and data["zoom"] == pytest.approx(trainer.look["zoom"], abs=0.01)
    assert _sheet(data).size == (5 * 32, 2 * 32)  # the targets above, what the layer made of each below
    x0, _, x1, _ = trainer.look["boxes"][0].tolist()
    assert data["boxes"][0][0] == pytest.approx((x0 + 1.5) / 3, abs=1e-3) and data["boxes"][0][2] == pytest.approx((x1 + 1.5) / 3, abs=1e-3)


def test_there_are_no_patches_to_show_in_the_other_ways_of_looking(session):
    layer, _ = _setup(session, _place_png(), sampling="scatter")
    assert session.training_patches(layer) == {"count": 0, "size": 0, "rows": 0, "step": None, "zoom": None, "boxes": [], "sheet": None}
    with pytest.raises(CommandError):
        session.training_patches("nope")


def test_the_patches_are_served_to_the_ui(session):
    layer, _ = _setup(session, _place_png())
    with TestClient(create_app(session, None, mads_per_sec=1e15), base_url="http://127.0.0.1", headers={"host": "127.0.0.1"}) as client:
        got = client.get(f"/api/layers/{layer}/patches")
        assert got.status_code == 200 and got.json()["count"] == 5 and got.json()["sheet"].startswith("data:image/png;base64,")
        assert client.get("/api/layers/nope/patches").status_code == 404
    assert math.isfinite(got.json()["zoom"])
