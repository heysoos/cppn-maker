"""Point curves per channel (All, R, G, B, A), each with its own exposure and contrast.

The curve maths is shared with the UI's WebGL preview through tests/fixtures/curves.json: both
sides build the same lookup table from the same points and check it against that file.
"""

import json
from pathlib import Path

import pytest
import torch

from cppn_maker.app.session import Session
from cppn_maker.composite.adjust import adjust_alpha, apply_adjust, curve_lut
from cppn_maker.document.model import ColorAdjust
from cppn_maker.document.serialize import DocumentError, doc_from_json, doc_to_json, validate

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "curves.json").read_text())

@pytest.fixture
def session(device, tmp_path):
    return Session(device, tmp_path / "work", tmp_path / "home", seed=4)


@pytest.fixture
def small_doc(session):
    return doc_from_json(doc_to_json(session.doc))


STRAIGHT = [[0, 0, 1 / 3, 1 / 3, 1, 1], [1, 1, 1 / 3, 1 / 3, 1, 1]]
# lifts the middle: (0.5, 0.75), level there
LIFT = [[0, 0, 1 / 3, 1 / 3, 1, 1], [0.5, 0.75, 1 / 3, 1 / 3, 0, 0], [1, 1, 1 / 3, 1 / 3, 1, 1]]


def test_a_straight_curve_changes_nothing():
    lut = curve_lut(STRAIGHT)
    assert len(lut) == FIXTURE["size"]
    assert lut == pytest.approx([k / (len(lut) - 1) for k in range(len(lut))], abs=1e-4)


def test_a_curve_passes_through_its_points():
    lut = curve_lut(LIFT)
    mid = (len(lut) - 1) // 2
    assert lut[0] == pytest.approx(0)
    assert lut[mid] == pytest.approx(0.75, abs=1e-4)
    assert lut[-1] == pytest.approx(1)


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: c["name"])
def test_the_lookup_table_matches_the_shared_fixture(case):
    lut = curve_lut(case["points"], levels=case.get("levels"))
    for index, value in case["expect"]:
        assert lut[index] == pytest.approx(value, abs=1e-4), (case["name"], index)


def _rgb(*values):
    return torch.tensor([values], dtype=torch.float32)


def test_the_all_curve_bends_every_colour_channel():
    out = apply_adjust(_rgb(0.5, 0.5, 0.5), ColorAdjust(curves={"all": {"points": LIFT}}))
    assert out[0].tolist() == pytest.approx([0.75, 0.75, 0.75], abs=1e-3)


def test_a_channel_has_its_own_exposure_and_contrast():
    out = apply_adjust(_rgb(0.25, 0.25, 0.25), ColorAdjust(curves={"r": {"exposure": 1.0}}))
    assert out[0].tolist() == pytest.approx([0.5, 0.25, 0.25], abs=1e-5)
    out = apply_adjust(_rgb(0.75, 0.75, 0.75), ColorAdjust(curves={"b": {"contrast": 1.0}}))
    assert out[0].tolist() == pytest.approx([0.75, 0.75, 1.0], abs=1e-5)


def test_the_all_curve_comes_before_the_channel_curves():
    # all: exposure +1 takes 0.25 to 0.5; then red's curve lifts 0.5 to 0.75
    adj = ColorAdjust(exposure=1.0, curves={"r": {"points": LIFT}})
    out = apply_adjust(_rgb(0.25, 0.25, 0.25), adj)
    assert out[0].tolist() == pytest.approx([0.75, 0.5, 0.5], abs=1e-3)


def test_the_alpha_curve_bends_transparency_only():
    adj = ColorAdjust(curves={"a": {"points": LIFT}})
    assert adjust_alpha(torch.tensor([0.5]), adj).tolist() == pytest.approx([0.75], abs=1e-3)
    assert torch.equal(apply_adjust(_rgb(0.5, 0.5, 0.5), adj), _rgb(0.5, 0.5, 0.5))
    assert adjust_alpha(torch.tensor([0.25]), ColorAdjust(curves={"a": {"exposure": 1.0}})).tolist() == pytest.approx([0.5])


def test_no_curves_leave_alpha_untouched():
    a = torch.rand(5)
    assert torch.equal(adjust_alpha(a, ColorAdjust(exposure=2.0)), a)


@pytest.mark.parametrize(
    "curves, message",
    [
        ({"x": {}}, "channel"),
        ({"r": {"points": [[0, 0, 0.3, 0.3, 1, 1]]}}, "two points"),
        ({"r": {"points": [[0.5, 0, 0.3, 0.3, 1, 1], [0.4, 1, 0.3, 0.3, 1, 1]]}}, "left to right"),
        ({"r": {"points": [[0, 0, 0.3, 0.3, 1, 1], [1, 2, 0.3, 0.3, 1, 1]]}}, "between 0 and 1"),
        ({"r": {"points": [[0, 0, 0.3, 1.5, 1, 1], [1, 1, 0.3, 0.3, 1, 1]]}}, "handle"),
        ({"all": {"exposure": 1.0}}, "All"),
        ({"r": {"exposure": float("nan")}}, "finite"),
        ({"r": {"bend": 1}}, "unknown"),
        ({"r": {"levels": [0, 1, 1, 0]}}, "levels"),
        ({"r": {"levels": [0.6, 1, 0.5, 0, 1]}}, "black"),
        ({"r": {"levels": [0, 0, 1, 0, 1]}}, "grey"),
        ({"r": {"levels": [0, 1, 1, -0.1, 1]}}, "between 0 and 1"),
    ],
)
def test_bad_curves_are_refused(curves, message, small_doc):
    small_doc.layers[0].adjust = ColorAdjust(curves=curves)
    with pytest.raises(DocumentError, match=message):
        validate(small_doc)


def test_curves_survive_a_command_undo_and_a_save(session):
    layer = session.doc.layers[0]
    session.apply({"op": "set_layer", "id": layer.id, "props": {"adjust": {"curves": {"r": {"exposure": 0.5, "points": LIFT}}}}})
    got = session.doc.layers[0].adjust.curves
    assert got["r"]["exposure"] == 0.5 and got["r"]["points"][1][1] == 0.75
    back = doc_from_json(doc_to_json(session.doc)).layers[0].adjust
    assert back.curves == got
    session.undo()
    assert session.doc.layers[0].adjust.curves == {}


# Levels: [in black, grey, in white, out black, out white]; grey is a gamma, 1 leaves mid grey.
IDENTITY_LEVELS = [0.0, 1.0, 1.0, 0.0, 1.0]


def test_identity_levels_change_nothing():
    assert curve_lut(STRAIGHT, levels=IDENTITY_LEVELS) == pytest.approx(curve_lut(STRAIGHT), abs=1e-6)


def test_levels_stretch_the_input_range_and_set_the_output_range():
    lut = curve_lut(STRAIGHT, levels=[0.25, 1.0, 0.75, 0.0, 1.0])
    n = len(lut) - 1
    assert lut[n // 4] == pytest.approx(0.0, abs=1e-6)  # at or below in black: black
    assert lut[n // 2] == pytest.approx(0.5, abs=1e-4)
    assert lut[3 * n // 4] == pytest.approx(1.0, abs=1e-6)
    lut = curve_lut(STRAIGHT, levels=[0.0, 1.0, 1.0, 0.2, 0.8])
    assert (lut[0], lut[-1]) == pytest.approx((0.2, 0.8), abs=1e-6)


def test_the_grey_level_is_a_gamma():
    lut = curve_lut(STRAIGHT, levels=[0.0, 2.0, 1.0, 0.0, 1.0])
    assert lut[(len(lut) - 1) // 4] == pytest.approx(0.25**0.5, abs=1e-4)


def test_levels_come_before_the_points():
    # levels take 0.25 to 0.5, then the lift takes 0.5 to 0.75
    out = apply_adjust(_rgb(0.25, 0.25, 0.25), ColorAdjust(curves={"all": {"levels": [0.0, 1.0, 0.5, 0.0, 1.0], "points": LIFT}}))
    assert out[0].tolist() == pytest.approx([0.75, 0.75, 0.75], abs=1e-3)


def test_levels_alone_act_and_on_one_channel_only():
    out = apply_adjust(_rgb(0.25, 0.25, 0.25), ColorAdjust(curves={"g": {"levels": [0.0, 1.0, 0.5, 0.0, 1.0]}}))
    assert out[0].tolist() == pytest.approx([0.25, 0.5, 0.25], abs=1e-3)
    a = adjust_alpha(torch.tensor([0.5]), ColorAdjust(curves={"a": {"levels": [0.0, 1.0, 1.0, 0.0, 0.5]}}))
    assert a.tolist() == pytest.approx([0.25], abs=1e-3)


def test_levels_survive_a_save(session):
    layer = session.doc.layers[0]
    session.apply({"op": "set_layer", "id": layer.id, "props": {"adjust": {"curves": {"b": {"levels": [0.1, 1.5, 0.9, 0.0, 1.0]}}}}})
    back = doc_from_json(doc_to_json(session.doc)).layers[0].adjust
    assert back.curves["b"]["levels"] == [0.1, 1.5, 0.9, 0.0, 1.0]
