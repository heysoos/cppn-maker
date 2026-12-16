"""Fourier features as in Tancik et al.: one shared set of waves, cos and sin of the same projection,
the scale read as cycles across the canvas. "classic" keeps the old features so old seeds look the same."""

import math

import pytest
import torch

from cppn_maker.document.model import NetworkSpec
import json

from cppn_maker.document.serialize import DocumentError, doc_from_json, doc_to_json, validate
from cppn_maker.net.cppn import FOURIER_MODES, SPAN, build_network, n_inputs, seeded_z, shape_signature
from cppn_maker.train.trainer import slow_parameters

NEW = [m for m in FOURIER_MODES if m != "classic"]


def _spec(mode, **kw):
    return NetworkSpec(**{"widths": [16, 8], "z_dim": 4, "fourier": True, "fourier_dim": 64, "fourier_scale": 3.0, "fourier_mode": mode, **kw})


def test_classic_is_the_default_and_keeps_its_parameters():
    assert NetworkSpec().fourier_mode == "classic"
    net = build_network(_spec("classic"), "cpu")
    assert hasattr(net, "amp") and not hasattr(net, "waves")


@pytest.mark.parametrize("mode", NEW)
def test_new_modes_pair_cos_and_sin_on_one_set_of_waves(mode):
    spec = _spec(mode)
    net = build_network(spec, "cpu")
    assert net.waves.shape == (64, n_inputs(spec)) and net.waves.requires_grad
    assert not hasattr(net, "amp") and not hasattr(net, "proj")
    x = torch.rand(50, n_inputs(spec)) * 4 - 2
    with torch.no_grad():
        f = net.features(x)
        assert f.shape == (50, 128)
        assert torch.allclose(f[:, :64] ** 2 + f[:, 64:] ** 2, torch.ones(50, 64), atol=1e-5)
        assert torch.allclose(f[:, :64], torch.cos(2 * math.pi * x @ net.waves.T), atol=1e-5)
        out = net(x, torch.tensor(seeded_z(0, 4)))
    assert out.shape == (50, 3) and torch.isfinite(out).all()


def test_gaussian_scale_is_linear_and_reads_as_cycles_across_the_canvas():
    a = build_network(_spec("gaussian", fourier_dim=512), "cpu").waves.detach()
    b = build_network(_spec("gaussian", fourier_dim=512, fourier_scale=6.0), "cpu").waves.detach()
    assert torch.allclose(b, 2 * a)
    cycles = a * SPAN  # cycles across the canvas's span of coordinates
    assert abs(float(cycles.std()) - 3.0) < 0.3


def test_uniform_stays_in_its_box():
    w = build_network(_spec("uniform", fourier_dim=512), "cpu").waves.detach() * SPAN
    assert float(w.abs().max()) <= 3.0 * math.sqrt(3) + 1e-5
    assert abs(float(w.std()) - 3.0) < 0.3


def test_grid_waves_run_along_one_input_each_log_spaced_up_to_the_scale():
    w = build_network(_spec("grid", fourier_scale=8.0), "cpu").waves.detach() * SPAN
    assert ((w != 0).sum(dim=1) == 1).all()
    mags = w.abs().sum(dim=1)
    assert float(mags.min()) == pytest.approx(1.0) and float(mags.max()) == pytest.approx(8.0)


def test_octaves_point_every_way_with_radii_from_one_cycle_to_the_scale():
    w = build_network(_spec("octaves", fourier_dim=512, fourier_scale=16.0), "cpu").waves.detach() * SPAN
    r = w.norm(dim=1)
    assert float(r.min()) >= 1.0 - 1e-5 and float(r.max()) <= 16.0 + 1e-4
    assert float(r.log2().std()) > 0.8  # spread across the octaves, not bunched at one size
    assert ((w != 0).sum(dim=1) > 1).float().mean() > 0.9  # not along the axes


def test_the_mode_changes_the_starting_weights_and_the_signature():
    assert shape_signature(_spec("gaussian")) != shape_signature(_spec("uniform"))


def test_the_waves_learn_with_the_slow_group():
    net = build_network(_spec("gaussian"), "cpu")
    assert any(p is net.waves for p in slow_parameters(net))


def test_an_unknown_mode_is_refused_and_a_known_one_round_trips():
    from cppn_maker.document.model import Canvas, CPPNLayer, Document, new_id

    doc = Document(canvas=Canvas(100, 50), layers=[CPPNLayer(id=new_id(), name="c", net=_spec("octaves"), z=[0.0] * 4)])
    validate(doc)
    assert doc_from_json(doc_to_json(doc)).layers[0].net.fourier_mode == "octaves"
    data = json.loads(doc_to_json(doc))
    del data["layers"][0]["net"]["fourier_mode"]
    assert doc_from_json(json.dumps(data)).layers[0].net.fourier_mode == "classic"  # files from before it
    doc.layers[0].net.fourier_mode = "wobbly"
    with pytest.raises(DocumentError, match="fourier_mode"):
        validate(doc)
