import dataclasses
import json
import warnings

import pytest
import torch

from cppn_maker.document.model import (
    Canvas,
    CPPNLayer,
    Document,
    Effect,
    FillLayer,
    ImageLayer,
    NetworkSpec,
    Transform,
    TrainSpec,
)
from cppn_maker.document.serialize import DocumentError, doc_from_json, doc_to_json, validate
from cppn_maker.effects import registry
from cppn_maker.effects.base import Space, resolve
from cppn_maker.net.coords import Region


def _doc(**layer_fields) -> Document:
    net = NetworkSpec(widths=[4], z_dim=2)
    layer = CPPNLayer(id="a", name="A", net=net, z=[0.0, 0.0], **layer_fields)
    return Document(canvas=Canvas(width_px=64, height_px=64), layers=[layer])


def test_effects_round_trip():
    effects = [Effect(id="e1", kind="blur", params={"radius": 0.03}), Effect(id="e2", kind="blur", enabled=False)]
    doc = _doc(effects=effects, effects_on=False)
    back = doc_from_json(doc_to_json(doc))
    assert back == doc
    assert back.layers[0].effects == effects and back.layers[0].effects_on is False


def test_every_layer_kind_carries_effects():
    for layer in (ImageLayer(id="i", name="I", asset="x"), FillLayer(id="f", name="F")):
        layer.effects = [Effect(id="e", kind="blur")]
        doc = Document(canvas=Canvas(width_px=8, height_px=8), layers=[layer])
        assert doc_from_json(doc_to_json(doc)) == doc


def test_old_file_has_no_effects():
    doc = _doc(train=TrainSpec())
    data = json.loads(doc_to_json(doc))
    for layer in data["layers"]:
        del layer["effects"], layer["effects_on"]
        del layer["train"]["through_effects"]
    back = doc_from_json(json.dumps(data))
    assert back.layers[0].effects == [] and back.layers[0].effects_on is True
    assert back.layers[0].train.through_effects is True


def test_unknown_kind_kept():
    doc = _doc(effects=[Effect(id="z", kind="from_the_future", params={"x": 1})])
    back = doc_from_json(doc_to_json(doc))
    validate(back)
    assert doc_to_json(back) == doc_to_json(doc)
    space = Space(Region(-1, -1, 1, 1, 8, 8), Transform())
    x = torch.rand(8, 8, 4)
    with warnings.catch_warnings(record=True) as w:
        warnings.simplefilter("always")
        out = registry.apply_stack(x, registry.active_effects(back.layers[0]) * 2, space)
    assert torch.equal(out, x) and len(w) == 1


def test_missing_params_take_defaults():
    mod = registry.effects()["blur"]
    space = Space(Region(-1, -1, 1, 1, 8, 8), Transform())
    out = resolve(mod.SPEC, {}, space)
    assert out["radius"] == pytest.approx(space.px(0.01))


def test_active_effects():
    on, off = Effect(id="a", kind="blur"), Effect(id="b", kind="blur", enabled=False)
    layer = _doc(effects=[on, off]).layers[0]
    assert registry.active_effects(layer) == [on]
    layer.effects_on = False
    assert registry.active_effects(layer) == []


def test_stack_reach_clamps_to_the_param_range():
    e = Effect(id="a", kind="blur", params={"radius": 5.0})
    assert registry.stack_reach([e]) == pytest.approx(3 * 0.1)


@pytest.mark.parametrize(
    "effects",
    [
        [Effect(id="a", kind="blur"), Effect(id="a", kind="blur")],
        [Effect(id="a", kind="blur", params=[1])],
        [Effect(id="", kind="blur")],
    ],
)
def test_validate_rejects(effects):
    with pytest.raises(DocumentError):
        validate(_doc(effects=effects))


def test_validate_accepts_good_effects():
    validate(_doc(effects=[Effect(id="a", kind="blur"), Effect(id="b", kind="blur")]))
