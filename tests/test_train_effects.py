"""Training sees a layer as the canvas shows it: through its colour settings and effects."""

import random
import types

import pytest
import torch

from cppn_maker.app.session import Session
from cppn_maker.effects import registry
from cppn_maker.effects.base import EffectSpec
from cppn_maker.train import trainer as T


def _session(tmp_path, effects=(), **props):
    s = Session(torch.device("cpu"), tmp_path / "work", tmp_path / "home", seed=4)
    layer = s.doc.layers[0].id
    s.apply({"op": "set_canvas", "props": {"width_px": 64, "height_px": 64}})
    s.apply({"op": "set_net", "id": layer, "props": {"widths": [16, 16], "z_dim": 2}})
    for kind, params in effects:
        s.apply({"op": "add_effect", "id": layer, "kind": kind, "params": params})
    objectives = [{"id": "vig", "kind": "image", "source": "vignette", "metric": "mse"}]
    s.apply({"op": "set_train", "id": layer, "props": {"resolution": 64, "warmup": 0, "objectives": objectives, **props}})
    return s, layer


def _spy(monkeypatch):
    """Record the picture each _loss call is given."""
    seen = []
    real = T.Trainer._loss

    def loss(self, o, rgba, *a, **k):
        seen.append(rgba.detach().clone())
        return real(self, o, rgba, *a, **k)

    monkeypatch.setattr(T.Trainer, "_loss", loss)
    return seen


def _run(s, layer, steps=1):
    torch.manual_seed(0)
    random.seed(0)
    s.train_start(layer)
    s.train_run(60.0, until_step=steps)


def test_through_threshold_changes_loss_input(tmp_path, monkeypatch):
    seen = _spy(monkeypatch)
    s, layer = _session(tmp_path, [("threshold", {"level": 0.5, "softness": 0.0})])
    _run(s, layer)
    rgb = seen[0][..., :3]
    luma = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    assert ((luma < 0.1) | (luma > 0.9)).float().mean() > 0.95  # soft stand-in is 0.05 wide: near-binary
    plain, _ = _session(tmp_path / "plain")
    seen.clear()
    _run(plain, plain.doc.layers[0].id)
    p = seen[0][..., :3]
    pl = p[..., 0] * 0.299 + p[..., 1] * 0.587 + p[..., 2] * 0.114
    assert ((pl < 0.1) | (pl > 0.9)).float().mean() < 0.95


def test_through_off_unchanged(tmp_path, monkeypatch):
    seen = _spy(monkeypatch)
    s, layer = _session(tmp_path / "a", [("threshold", {})], through_effects=False)
    _run(s, layer)
    plain, pl = _session(tmp_path / "b")
    off = seen[0]
    seen.clear()
    _run(plain, pl)
    assert torch.allclose(off, seen[0])


def test_gradients_reach_net(tmp_path):
    s, layer = _session(tmp_path, [("blur", {})])
    net = s.ctx.nets.get(s.doc.layers[0])
    before = torch.cat([p.detach().flatten().clone() for p in net.parameters()])
    _run(s, layer)
    after = torch.cat([p.detach().flatten() for p in s.ctx.nets.get(s.doc.layers[0]).parameters()])
    assert not torch.equal(before, after)


def test_scatter_falls_back(tmp_path, monkeypatch):
    seen = _spy(monkeypatch)
    s, layer = _session(tmp_path / "a", [("blur", {})], sampling="scatter", points=500)
    _run(s, layer, 2)
    assert s.trainer.message == "Effects that read neighbours train on the full grid."
    assert seen[0].shape[:2] == (64, 64)  # the grid, not points
    assert T.needs_grid(s.doc.layers[0])

    seen.clear()
    t, tl = _session(tmp_path / "b", [("threshold", {})], sampling="scatter", points=500)
    _run(t, tl)
    assert t.trainer.message is None
    assert seen[0].shape == (500, 1, 4)  # scatter kept
    assert not T.needs_grid(t.doc.layers[0])


def test_skip_left_out(tmp_path, monkeypatch):
    mod = types.SimpleNamespace(
        SPEC=EffectSpec(kind="stub_skip", label="Stub", group="Tone", help="", params=(), training="skip", local=False, picture="curve", training_note="left out"),
        REACH=0,
        apply=lambda rgba, p, soft=False: torch.zeros_like(rgba),
    )
    monkeypatch.setitem(registry.effects(), "stub_skip", mod)  # removed again when the test ends
    seen = _spy(monkeypatch)
    s, layer = _session(tmp_path, [], sampling="scatter", points=500)
    from cppn_maker.document.model import Effect

    s.doc.layers[0].effects.append(Effect(id="fx-stub", kind="stub_skip", params={}))
    assert not T.through(s.doc.layers[0])
    assert not T.needs_grid(s.doc.layers[0])
    _run(s, layer)
    assert float(seen[0].abs().sum()) > 0  # the stub would have zeroed it


def test_goal_chart_shows_the_layer_with_its_effects(tmp_path):
    import io

    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (32, 32), (128, 128, 128)).save(buf, format="PNG")
    s, layer = _session(tmp_path, [("threshold", {"level": 0.5, "softness": 0.0})])
    asset = s.import_asset(buf.getvalue(), "grey.png")["id"]
    s.apply({"op": "set_train", "id": layer, "props": {"objectives": [{"id": "g", "kind": "image", "asset": asset, "metric": "mse"}]}})
    bars = s.objective_chart(layer, "g")["layer"]
    assert sum(bars[1:-1]) < 0.05  # near all or nothing (training's stand-in for the step is a little soft)
    s.apply({"op": "set_train", "id": layer, "props": {"through_effects": False}})
    assert sum(s.objective_chart(layer, "g")["layer"][1:-1]) > 0.2
