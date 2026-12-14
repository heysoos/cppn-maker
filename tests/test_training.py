import io
import time

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient
from PIL import Image

from cppn_maker.app.server import create_app
from cppn_maker.app.session import CommandError, Session
from cppn_maker.composite.compositor import composite_region
from cppn_maker.net.coords import canvas_region
from cppn_maker.train import losses as L


def _png(arr):
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()


def _target_png(size=64):
    y, x = np.mgrid[0:size, 0:size] / size
    return _png((np.stack([x, y, 1 - x], -1) * 255).astype(np.uint8))


@pytest.fixture
def session(device, tmp_path):
    s = Session(device, tmp_path / "work", tmp_path / "home", seed=4)
    layer = s.doc.layers[0].id
    s.apply({"op": "set_canvas", "props": {"width_px": 300, "height_px": 200}})
    s.apply({"op": "set_net", "id": layer, "props": {"widths": [32, 16], "z_dim": 4}})
    asset = s.import_asset(_target_png(), "target.png")["id"]
    s.apply({"op": "set_train", "id": layer, "props": {"resolution": 64, "preview_every": 5, "objectives": [{"id": "img", "kind": "image", "asset": asset}]}})
    s.new_history()
    return s


def _image(s):
    return composite_region(s.doc, canvas_region(s.doc.canvas, 60, 40), s.ctx)


def test_losses_are_zero_for_identical_images_and_grow_with_difference(device):
    g = torch.Generator().manual_seed(0)
    a = torch.rand(48, 64, 3, generator=g).to(device)
    noisy = (a + 0.2 * torch.randn(48, 64, 3, generator=g).to(device)).clamp(0, 1)
    for metric in ("mse", "luma", "ssim"):
        assert float(L.image_loss(a, a, metric)) < 1e-6
        assert float(L.image_loss(noisy, a, metric)) > 1e-3
    assert float(L.image_loss(a * 0.5 + 0.2, a, "mse", match_contrast=True)) < 1e-6  # same picture, different contrast
    assert float(L.spectral_loss(a, L.radial_spectrum(a))) < 1e-8
    half = torch.zeros(48, 64, device=device)
    half[:, :32] = 1
    assert float(L.image_loss(noisy, a, "mse", weight=half)) > 0 and float(L.image_loss(torch.where(half[..., None] > 0, a, noisy), a, "mse", weight=half)) < 1e-9


def test_spectrum_slope_of_white_and_brown_noise(device):
    g = torch.Generator().manual_seed(1)
    white = torch.rand(128, 128, 3, generator=g).to(device)
    assert float(L.spectral_loss(white, L.slope_spectrum(0.0, device=device))) < float(L.spectral_loss(white, L.slope_spectrum(2.0, device=device)))


def test_fit_target_cover_contain_and_stretch(device, session):
    asset = session.import_asset(_png(np.full((10, 40, 3), 255, np.uint8)), "wide.png")["id"]
    store = session.ctx.assets
    assert L.fit_target(store, asset, 20, 20, "stretch", device).shape == (20, 20, 4)
    assert float(L.fit_target(store, asset, 20, 20, "cover", device)[..., 3].min()) == 1.0
    contain = L.fit_target(store, asset, 20, 20, "contain", device)[..., 3]
    assert float(contain[0, 10]) == 0.0 and float(contain[10, 10]) == 1.0  # bars above and below


def test_training_lowers_the_loss_and_is_one_undo_step(session):
    layer = session.doc.layers[0].id
    before = _image(session)
    key = session.state()["renderKeys"][layer]
    session.train_start(layer)
    first = None
    for _ in range(40):
        session.train_run(0.02)
        first = first or session.trainer.last["total"]
    assert session.trainer.step >= 40 and session.trainer.last["total"] < 0.7 * first
    assert session.state()["renderKeys"][layer] != key  # previews repaint the layer
    session.train_stop()
    steps = session.trainer.step
    state = session.state()
    assert state["undo"]["undoLabel"] == "Train layer" and state["doc"]["layers"][0]["trained_steps"] == steps and state["project"]["dirty"]
    assert (_image(session) - before).abs().max() > 1e-3
    session.undo()
    assert (_image(session) - before).abs().max() <= 1e-6 and session.doc.layers[0].trained_steps == 0
    session.redo()
    assert session.doc.layers[0].trained_steps == steps


def test_settings_changed_mid_run_apply_on_the_next_slice(session):
    layer = session.doc.layers[0].id
    session.train_start(layer)
    session.train_run(0.02)
    assert session.trainer.lr == pytest.approx(1e-3)
    session.apply({"op": "set_train", "id": layer, "props": {"lr": 1e-4, "optimizer": "sgd"}})
    session.train_run(0.02)
    assert session.trainer.lr == pytest.approx(1e-4) and session.trainer.status == "running"
    session.train_pause()
    step = session.trainer.step
    assert session.train_run(0.02) is None and session.trainer.step == step
    session.train_resume()
    session.train_run(0.02)
    assert session.trainer.step > step
    session.apply({"op": "reseed", "id": layer, "seed": 5})  # replaces the network: the run ends first
    assert session.trainer.status == "stopped"
    labels = []
    while session.state()["undo"]["canUndo"]:
        labels.append(session.state()["undo"]["undoLabel"])
        session.undo()
    assert labels == ["New seed", "Train layer", "Train layer", "Training settings"]


def test_training_needs_an_objective_and_stops_itself_on_trouble(session):
    layer = session.doc.layers[0].id
    session.apply({"op": "set_train", "id": layer, "props": {"max_steps": 3}})
    session.train_start(layer)
    for _ in range(10):
        session.train_run(0.05)
    assert session.trainer.status == "stopped" and session.trainer.step == 3 and "limit" in session.trainer.message
    session.apply({"op": "set_train", "id": layer, "props": {"objectives": []}})
    with pytest.raises(CommandError, match="objective"):
        session.train_start(layer)


def test_spectral_and_style_objectives_train(session, monkeypatch):
    layer = session.doc.layers[0].id
    asset = session.doc.layers[0].train.objectives[0].asset
    monkeypatch.setattr(L, "load_vgg", lambda device: L.VGGFeatures().eval().to(device))  # random weights: no download
    objectives = [
        {"id": "sp", "kind": "spectral", "spectrum": "slope", "beta": 2.0},
        {"id": "st", "kind": "style", "asset": asset},
    ]
    session.apply({"op": "set_train", "id": layer, "props": {"objectives": objectives}})
    session.train_start(layer)
    session.train_run(0.3)
    assert session.trainer.status == "running", session.trainer.message
    assert set(session.trainer.last["objectives"]) == {"sp", "st"}


def test_training_over_the_socket_reports_progress_and_stays_responsive(session):
    app = create_app(session, None, mads_per_sec=1e15)
    layer = session.doc.layers[0].id
    with TestClient(app, base_url="http://127.0.0.1", headers={"host": "127.0.0.1"}) as client:
        asset = session.doc.layers[0].train.objectives[0].asset
        assert client.get(f"/api/assets/{asset}/thumb").headers["content-type"] == "image/png"
        assert client.get(f"/api/assets/{asset}/info").json() == {"id": asset, "width": 64, "height": 64}
        assert client.get("/api/assets/nope/info").status_code == 404
        with client.websocket_connect("/ws") as ws:

            def until(kind, ok=lambda m: True, limit=400):
                import json

                for _ in range(limit):
                    msg = ws.receive()
                    if msg.get("text"):
                        m = json.loads(msg["text"])
                        if m["type"] == kind and ok(m):
                            return m
                raise AssertionError(f"no {kind}")

            ws.send_json({"type": "train", "action": "start", "layer": layer})
            first = until("train_status", lambda m: m["status"] == "running")
            assert first["reset"]
            later = until("train_status", lambda m: m["step"] >= 10)
            assert later["history"] and later["losses"]["total"] is not None and later["stepsPerSec"] > 0
            assert later["history"][-1][3] == pytest.approx(1e-3)  # each row carries the learning rate, for marking decays
            until("keys")
            sent = time.time()
            ws.send_json({"type": "cmd", "seq": 1, "cmd": {"op": "set_layer", "id": layer, "props": {"opacity": 0.5}}})
            assert until("state", lambda m: m["ack"] == 1)["doc"]["layers"][0]["opacity"] == 0.5
            assert time.time() - sent < 2.0
            ws.send_json({"type": "hello", "seq": 1})  # a reopened window gets the whole history
            again = until("train_status", lambda m: m["reset"])
            assert len(again["history"]) >= 10
            ws.send_json({"type": "train", "action": "pause", "layer": layer})
            paused = until("train_status", lambda m: m["status"] == "paused")
            ws.send_json({"type": "train", "action": "stop", "layer": layer})
            assert until("state", lambda m: m["undo"]["undoLabel"] == "Train layer")["doc"]["layers"][0]["trained_steps"] == paused["step"]


def _count_input_builds(monkeypatch):
    from cppn_maker.train import trainer as T

    calls = []
    real = T.build_inputs
    monkeypatch.setattr(T, "build_inputs", lambda *a, **k: calls.append(1) or real(*a, **k))
    return calls


def test_network_inputs_are_built_once_while_nothing_about_them_changes(session, monkeypatch):
    calls = _count_input_builds(monkeypatch)
    layer = session.doc.layers[0].id
    session.train_start(layer)
    for _ in range(3):
        session.train_run(0.05)
    assert session.trainer.step > 3
    assert len(calls) == 1


def test_network_inputs_are_rebuilt_when_the_layer_moves_or_its_inputs_change(session, monkeypatch):
    calls = _count_input_builds(monkeypatch)
    layer = session.doc.layers[0].id
    session.train_start(layer)
    session.train_run(0.03)
    session.apply({"op": "set_layer", "id": layer, "props": {"transform": {"tx": 0.3}}})
    session.train_run(0.03)
    assert len(calls) == 2
    session.apply({"op": "set_train", "id": layer, "props": {"resolution": 96}})
    session.train_run(0.03)
    assert len(calls) == 3


def test_coordinate_noise_still_builds_inputs_every_step(session, monkeypatch):
    calls = _count_input_builds(monkeypatch)
    layer = session.doc.layers[0].id
    session.apply({"op": "set_train", "id": layer, "props": {"coord_noise": 0.5}})
    session.train_start(layer)
    session.train_run(0.05)
    assert len(calls) == session.trainer.step > 1


def test_a_layer_reseeded_while_a_render_was_running_can_still_be_trained(session):
    layer = session.doc.layers[0].id
    with torch.inference_mode():  # the edit was let through in the middle of a render
        session.apply({"op": "reseed", "id": layer, "seed": 999})
    session.apply({"op": "set_train", "id": layer, "props": {"objectives": [{"id": "an", "kind": "anchor"}, {"id": "sp", "kind": "spectral", "source": "original"}]}})
    session.train_start(layer)
    session.train_run(0.3)
    assert session.trainer.status == "running", session.trainer.message
