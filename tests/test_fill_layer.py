import math

import pytest

from cppn_maker.app.session import CommandError, Session, render_key
from cppn_maker.composite.compositor import composite_region
from cppn_maker.document.model import Canvas, Document
from cppn_maker.document.serialize import DocumentError, doc_from_json, doc_to_json, referenced_assets, validate
from cppn_maker.factory import new_fill_layer
from cppn_maker.net.coords import canvas_region
from cppn_maker.render.layer import render_layer
from cppn_maker.render.progressive import render_progressive

WIDE = Canvas(300, 200)
SQUARE = Canvas(100, 100)


def _px(out, x, y):
    return out[y, x].tolist()


def test_a_solid_fill_covers_the_canvas_with_its_colour(ctx):
    layer = new_fill_layer("fill", color="#ff8000")
    out = render_layer(layer, WIDE, canvas_region(WIDE), ctx)
    assert out.shape == (200, 300, 4)
    for x, y in ((0, 0), (299, 199), (150, 100)):
        assert _px(out, x, y) == pytest.approx([1, 128 / 255, 0, 1], abs=1e-4)


def test_a_solid_fill_can_be_partly_transparent(ctx):
    layer = new_fill_layer("fill", color="#ff000080")
    out = render_layer(layer, SQUARE, canvas_region(SQUARE), ctx)
    assert _px(out, 50, 50) == pytest.approx([1, 0, 0, 128 / 255], abs=1e-4)


def test_a_linear_fill_runs_across_the_canvas_from_left_to_right(ctx):
    layer = new_fill_layer("fill", fill="linear", stops=[[0.0, "#000000"], [1.0, "#ffffff"]])
    out = render_layer(layer, WIDE, canvas_region(WIDE), ctx)
    assert _px(out, 0, 100)[0] == pytest.approx(0.0, abs=0.01)
    assert _px(out, 150, 100)[0] == pytest.approx(0.5, abs=0.01)
    assert _px(out, 299, 100)[0] == pytest.approx(1.0, abs=0.01)
    assert _px(out, 150, 0) == pytest.approx(_px(out, 150, 199))  # the same all the way down
    assert _px(out, 150, 100)[3] == 1.0


def test_a_linear_fill_turns_with_its_layer(ctx):
    layer = new_fill_layer("fill", fill="linear", stops=[[0.0, "#000000"], [1.0, "#ffffff"]])
    layer.transform.rotation = math.pi / 2
    out = render_layer(layer, SQUARE, canvas_region(SQUARE), ctx)
    across = abs(_px(out, 5, 50)[0] - _px(out, 95, 50)[0])
    down = abs(_px(out, 50, 5)[0] - _px(out, 50, 95)[0])
    assert across < 0.02 and down > 0.8


def test_a_radial_fill_spreads_from_the_layers_centre(ctx):
    layer = new_fill_layer("fill", fill="radial", stops=[[0.0, "#ffffff"], [1.0, "#000000"]])
    out = render_layer(layer, SQUARE, canvas_region(SQUARE), ctx)
    assert _px(out, 50, 50)[0] > 0.97
    assert _px(out, 75, 50)[0] == pytest.approx(0.5, abs=0.02)
    assert _px(out, 50, 0)[0] < 0.03 and _px(out, 0, 50)[0] < 0.03
    assert _px(out, 0, 0)[0] == 0.0  # past the last colour it stays that colour

    layer.transform.tx = 0.5
    moved = render_layer(layer, SQUARE, canvas_region(SQUARE), ctx)
    assert _px(moved, 75, 50)[0] > 0.97


def test_a_gradient_fades_to_transparent_without_darkening(ctx):
    layer = new_fill_layer("fill", fill="linear", stops=[[0.0, "#ff0000"], [1.0, "#00000000"]])
    out = render_layer(layer, SQUARE, canvas_region(SQUARE), ctx)
    r, g, b, a = _px(out, 50, 50)
    assert a == pytest.approx(0.5, abs=0.02)
    assert r > 0.97 and g < 0.01 and b < 0.01  # still red, only more see-through


def test_a_fill_layer_is_drawn_in_one_pass(ctx):
    layer = new_fill_layer("fill", fill="radial")
    passes = list(render_progressive(layer, WIDE, canvas_region(WIDE), ctx, pixels_per_sec=10.0))
    assert len(passes) == 1 and passes[0].shape == (200, 300, 4)


def test_a_fill_layer_survives_saving_as_text():
    layer = new_fill_layer("fill", fill="linear", color="#102030", stops=[[0.0, "#ff0000"], [0.4, "#00ff0080"], [1.0, "#0000ff"]])
    doc = Document(canvas=Canvas(64, 64), layers=[layer])
    validate(doc)
    back = doc_from_json(doc_to_json(doc))
    assert back.layers[0].kind == "fill"
    assert doc_to_json(back) == doc_to_json(doc)
    assert referenced_assets(back) == set()


@pytest.mark.parametrize(
    "fields",
    [
        {"fill": "conic"},
        {"color": "red"},
        {"color": "#12345"},
        {"fill": "linear", "stops": [[0.0, "#000000"]]},
        {"fill": "linear", "stops": [[0.0, "#000000"], [1.5, "#ffffff"]]},
        {"fill": "linear", "stops": [[0.0, "#000000"], [1.0, "white"]]},
    ],
)
def test_a_fill_that_makes_no_sense_is_refused(fields):
    doc = Document(canvas=Canvas(64, 64), layers=[new_fill_layer("fill", **fields)])
    with pytest.raises(DocumentError):
        validate(doc)


@pytest.fixture
def session(device, tmp_path):
    return Session(device, tmp_path / "work", tmp_path / "home", seed=4)


def test_add_fill_puts_a_fill_layer_on_top_and_undo_takes_it_away(session):
    created = session.apply({"op": "add_fill", "props": {"color": "#00ff00"}})
    top = session.doc.layers[-1]
    assert created == top.id and top.kind == "fill" and top.color == "#00ff00" and top.fill == "solid"
    out = composite_region(session.doc, canvas_region(session.doc.canvas, 30, 20), session.ctx)
    assert out[10, 15, :3].tolist() == pytest.approx([0, 1, 0], abs=0.01)
    session.undo()
    assert all(layer.kind != "fill" for layer in session.doc.layers)


def test_add_fill_goes_above_the_named_layer(session):
    session.apply({"op": "add_cppn"})
    first = session.doc.layers[0].id
    session.apply({"op": "add_fill", "above": first})
    assert [layer.kind for layer in session.doc.layers] == ["cppn", "fill", "cppn"]


def test_set_fill_changes_the_fill_and_what_is_drawn(session):
    session.apply({"op": "add_fill"})
    layer = session.doc.layers[-1]
    before = session.state_key(layer)
    session.apply({"op": "set_fill", "id": layer.id, "props": {"fill": "radial", "stops": [[0.0, "#ffffff"], [1.0, "#ff0000"]]}})
    layer = session.doc.layers[-1]
    assert layer.fill == "radial" and [list(s) for s in layer.stops] == [[0.0, "#ffffff"], [1.0, "#ff0000"]]
    assert session.state_key(layer) != before
    assert render_key(layer, 0, session.doc.canvas) == session.state_key(layer)


def test_set_fill_refuses_other_layers_and_unknown_settings(session):
    cppn = session.doc.layers[0]
    with pytest.raises(CommandError):
        session.apply({"op": "set_fill", "id": cppn.id, "props": {"color": "#000000"}})
    session.apply({"op": "add_fill"})
    fill = session.doc.layers[-1]
    with pytest.raises(CommandError):
        session.apply({"op": "set_fill", "id": fill.id, "props": {"angle": 3}})
    with pytest.raises(CommandError):
        session.apply({"op": "set_fill", "id": fill.id, "props": {"color": "nope"}})
    assert session.doc.layers[-1].color == fill.color


def test_a_fill_layer_is_kept_in_a_saved_project_and_can_be_duplicated(session, tmp_path):
    session.apply({"op": "add_fill", "props": {"fill": "linear"}})
    fill = session.doc.layers[-1]
    session.apply({"op": "duplicate_layer", "id": fill.id})
    assert [layer.kind for layer in session.doc.layers][-2:] == ["fill", "fill"]
    path = tmp_path / "fills.cppn"
    session.save(path)
    other = Session(session.device, tmp_path / "work2", tmp_path / "home2", seed=1)
    other.open(path)
    assert [layer.kind for layer in other.doc.layers][-2:] == ["fill", "fill"]
    assert other.doc.layers[-1].fill == "linear"


def test_a_linear_fill_still_spans_the_canvas_after_the_canvas_changes_shape(session):
    session.apply({"op": "set_canvas", "props": {"width_px": 300, "height_px": 200}})
    session.apply({"op": "add_fill", "props": {"fill": "linear"}})
    session.apply({"op": "set_canvas", "props": {"width_px": 300, "height_px": 300}})
    layer = session.doc.layers[-1]
    out = render_layer(layer, session.doc.canvas, canvas_region(session.doc.canvas, 150, 150), session.ctx)
    assert out[75, 0, 0] < 0.02 and out[75, 149, 0] > 0.98
