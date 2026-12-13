"""Painting with a brush: on a layer's mask, on an image or paint layer, and layers that mask the one below."""

import io

import numpy as np
import pytest
import torch
from PIL import Image

from cppn_maker.app.session import CommandError, Session
from cppn_maker.composite.compositor import composite_region
from cppn_maker.net.coords import canvas_region
from cppn_maker.paint.brush import stroke_coverage

W, H = 60, 40  # the size the tests look at the 3:2 canvas in


@pytest.fixture
def session(device, tmp_path):
    s = Session(device, tmp_path / "work", tmp_path / "home", seed=4)
    s.apply({"op": "set_canvas", "props": {"width_px": 300, "height_px": 200}})
    s.apply({"op": "set_net", "id": s.doc.layers[0].id, "props": {"widths": [16, 8], "z_dim": 4}})
    s.new_history()
    return s


def _alpha(s):
    return composite_region(s.doc, canvas_region(s.doc.canvas, W, H), s.ctx)[..., 3]


def _image(s):
    return composite_region(s.doc, canvas_region(s.doc.canvas, W, H), s.ctx)


def _stroke(s, layer_id, points, **kw):
    cmd = {"op": "paint", "id": layer_id, "on": "mask", "points": points, "size": 0.5, "feather": 0.0, "opacity": 1.0, "erase": True, **kw}
    s.apply(cmd)


def test_a_stroke_covers_its_width_and_feathers_at_the_edge(device):
    hard = stroke_coverage(40, 60, [[10.0, 20.0], [50.0, 20.0]], radius=6.0, feather=0.0, device=device)
    assert hard[20, 30] == 1 and hard[20, 8] == 1 and hard[5, 30] == 0 and hard[20, 58] == 0
    soft = stroke_coverage(40, 60, [[10.0, 20.0], [50.0, 20.0]], radius=6.0, feather=1.0, device=device)
    assert soft[20, 30] > 0.9 and 0.2 < soft[17, 30] < 0.8 and soft[12, 30] == 0
    dot = stroke_coverage(40, 60, [[30.0, 20.0]], radius=4.0, feather=0.0, device=device)
    assert dot[20, 30] == 1 and dot[20, 40] == 0


def test_painting_on_a_layer_without_a_mask_gives_it_one_and_hides_the_stroke(session):
    layer_id = session.doc.layers[0].id
    assert float(_alpha(session).min()) == 1
    _stroke(session, layer_id, [[-0.6, 0.0], [0.6, 0.0]])  # a horizontal bar through the middle
    alpha = _alpha(session)
    assert float(alpha[H // 2, W // 2]) < 0.02 and float(alpha[2, W // 2]) > 0.98 and float(alpha[H // 2, 1]) > 0.98
    mask = session.doc.layers[0].mask
    assert mask is not None and not mask.linked and not mask.invert and session.state()["undo"]["undoLabel"] == "Paint mask"

    _stroke(session, layer_id, [[0.0, 0.0]], erase=False)  # paint the middle back in
    assert float(_alpha(session)[H // 2, W // 2]) > 0.98 and float(_alpha(session)[H // 2, W // 2 - 12]) < 0.02
    session.undo()
    session.undo()
    assert session.doc.layers[0].mask is None and float(_alpha(session).min()) == 1


def test_brush_opacity_and_feather_soften_the_mask(session):
    layer_id = session.doc.layers[0].id
    _stroke(session, layer_id, [[0.0, 0.0]], opacity=0.5, size=1.0)
    assert float(_alpha(session)[H // 2, W // 2]) == pytest.approx(0.5, abs=0.02)
    _stroke(session, layer_id, [[0.0, 0.0]], opacity=0.5, size=1.0)  # a second pass builds up
    assert float(_alpha(session)[H // 2, W // 2]) == pytest.approx(0.25, abs=0.02)
    session.undo()
    session.undo()
    _stroke(session, layer_id, [[0.0, 0.0]], feather=1.0, size=1.6)
    row = _alpha(session)[H // 2]
    assert float(row[W // 2]) < 0.05 and 0.2 < float(row[W // 2 + 8]) < 0.8 and float(row[W - 1]) > 0.98


def test_an_imported_mask_keeps_its_look_when_painted_on(session):
    layer_id = session.doc.layers[0].id
    grey = np.zeros((40, 60), np.uint8)
    grey[:, :30] = 255  # left half shows
    buf = io.BytesIO()
    Image.fromarray(grey).save(buf, format="PNG")
    asset = session.import_asset(buf.getvalue(), "m.png")["id"]
    session.apply({"op": "set_mask", "id": layer_id, "mask": {"asset": asset, "channel": "luma", "invert": True}})
    before = _alpha(session)
    _stroke(session, layer_id, [[1.0, -0.8]], size=0.2)  # a dab in the showing (right) half, near the top
    after = _alpha(session)
    assert float(after[4, 50]) < 0.05 < 0.95 < float(before[4, 50])
    same = [c for c in range(W) if abs(c - W // 2) > 2]  # away from the dab and the mask's own edge it is the same mask
    assert torch.allclose(after[30:, same], before[30:, same], atol=0.03)
    assert session.doc.layers[0].mask.invert is False


def test_a_paint_layer_takes_colour_and_can_be_erased(session):
    paint = session.apply({"op": "add_paint"})
    layer = session.doc.layers[-1]
    assert layer.kind == "image" and layer.name.startswith("Paint") and float(_alpha(session).min()) == 1
    only = lambda: composite_region(type(session.doc)(session.doc.canvas, [session.doc.layers[-1]]), canvas_region(session.doc.canvas, W, H), session.ctx)  # noqa: E731
    assert float(only()[..., 3].max()) == 0
    session.apply({"op": "paint", "id": paint, "on": "layer", "points": [[-0.5, 0.0], [0.5, 0.0]], "size": 0.4, "feather": 0, "opacity": 1, "erase": False, "colour": "#ff0000"})
    px = only()[H // 2, W // 2]
    assert px.tolist() == pytest.approx([1, 0, 0, 1], abs=0.02) and float(only()[2, 2, 3]) == 0
    session.apply({"op": "paint", "id": paint, "on": "layer", "points": [[0.0, 0.0]], "size": 0.4, "feather": 0, "opacity": 1, "erase": True})
    assert float(only()[H // 2, W // 2, 3]) < 0.02 < 0.98 < float(only()[H // 2, W // 2 - 10, 3])
    assert session.state()["undo"]["undoLabel"] == "Erase"


def test_painting_lands_under_the_cursor_on_a_moved_and_scaled_layer(session):
    paint = session.apply({"op": "add_paint"})
    session.apply({"op": "set_layer", "id": paint, "props": {"transform": {"tx": 0.6, "ty": -0.3, "scale": 0.5}}})
    session.apply({"op": "paint", "id": paint, "on": "layer", "points": [[0.6, -0.3]], "size": 0.2, "feather": 0, "opacity": 1, "erase": False, "colour": "#ffffff"})
    region = canvas_region(session.doc.canvas, W, H)
    out = composite_region(type(session.doc)(session.doc.canvas, [session.doc.layers[-1]]), region, session.ctx)[..., 3]
    y, x = np.unravel_index(int(out.argmax()), out.shape)
    assert abs(x - (0.6 / 1.5 + 1) / 2 * W) <= 1.5 and abs(y - (-0.3 + 1) / 2 * H) <= 1.5
    assert float(out.sum()) == pytest.approx(3.14159 * (0.1 / 2 * H) ** 2, rel=0.35)  # the size is in canvas units, whatever the layer's scale


def test_a_layer_clipped_to_the_one_below_shows_only_where_that_layer_does(session):
    cppn = session.doc.layers[0].id
    paint = session.apply({"op": "add_paint"})
    session.apply({"op": "paint", "id": paint, "on": "layer", "points": [[-0.6, 0.0], [0.6, 0.0]], "size": 0.5, "feather": 0, "opacity": 1, "erase": False, "colour": "#ffffff"})
    session.apply({"op": "move_layer", "id": paint, "index": 0})  # the painted shape underneath, the pattern above it
    plain = composite_region(type(session.doc)(session.doc.canvas, [session.doc.layers[1]]), canvas_region(session.doc.canvas, W, H), session.ctx)
    assert float(_alpha(session).min()) == 1
    session.apply({"op": "set_layer", "id": cppn, "props": {"clip": True}})
    assert session.state()["undo"]["undoLabel"] == "Clip to the layer below"
    out = _image(session)
    assert float(out[H // 2, W // 2, 3]) > 0.98 and float(out[2, W // 2, 3]) < 0.02  # the pattern shows only on the painted bar
    assert torch.allclose(out[H // 2, W // 2, :3], plain[H // 2, W // 2, :3], atol=0.02)  # and covers the white paint there

    session.apply({"op": "set_layer", "id": paint, "props": {"visible": False}})  # hiding the base hides what is clipped to it
    assert float(_alpha(session).max()) == 0
    with pytest.raises(CommandError, match="below"):
        session.apply({"op": "set_layer", "id": paint, "props": {"clip": True}})


def test_a_document_saved_with_the_earlier_mask_flag_still_opens(session):
    from cppn_maker.document.serialize import doc_from_json, doc_to_json
    import json

    data = json.loads(doc_to_json(session.doc))
    data["layers"][0]["mask_below"] = False
    del data["layers"][0]["clip"]
    assert doc_from_json(json.dumps(data)).layers[0].clip is False


def test_only_image_layers_take_paint_directly(session):
    with pytest.raises(CommandError, match="mask"):
        session.apply({"op": "paint", "id": session.doc.layers[0].id, "on": "layer", "points": [[0, 0]], "size": 0.2, "feather": 0, "opacity": 1, "erase": False})
    with pytest.raises(CommandError):
        session.apply({"op": "paint", "id": session.doc.layers[0].id, "on": "mask", "points": [], "size": 0.2, "feather": 0, "opacity": 1, "erase": True})


def test_a_layers_mask_can_be_fetched_as_a_small_picture(session):
    from fastapi.testclient import TestClient

    from cppn_maker.app.server import create_app

    layer_id = session.doc.layers[0].id
    with TestClient(create_app(session, None), base_url="http://127.0.0.1", headers={"host": "127.0.0.1"}) as client:
        assert client.get(f"/api/layers/{layer_id}/mask").status_code == 404
        _stroke(session, layer_id, [[-0.6, 0.0], [0.6, 0.0]])
        reply = client.get(f"/api/layers/{layer_id}/mask?size=60")
        assert reply.status_code == 200
        grey = np.asarray(Image.open(io.BytesIO(reply.content)).convert("L"))
        assert grey.shape == (H, W) and grey[H // 2, W // 2] < 10 and grey[2, 2] > 245


def test_changing_the_canvas_shape_redraws_images_and_masks(session):
    paint = session.apply({"op": "add_paint"})
    _stroke(session, session.doc.layers[0].id, [[0.0, 0.0]])
    before = session.state()
    session.apply({"op": "set_canvas", "props": {"width_px": 200, "height_px": 300}})  # an image is fitted to the canvas, so its picture changed
    after = session.state()
    assert after["renderKeys"][paint] != before["renderKeys"][paint]
    layer_id = session.doc.layers[0].id
    assert after["maskKeys"][layer_id] != before["maskKeys"][layer_id]
