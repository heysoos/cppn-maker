"""The marquee (a selection), Delete inside it, the brush kept inside it, and the Fill tool."""

import numpy as np
import pytest

from cppn_maker.app.session import CommandError, Session
from cppn_maker.paint.selection import coverage, parse_selection


@pytest.fixture
def session(device, tmp_path):
    s = Session(device, tmp_path / "work", tmp_path / "home", seed=4)
    s.apply({"op": "set_canvas", "props": {"width_px": 40, "height_px": 40}})
    s.new_history()
    return s


def _paint_layer(s):
    return s.apply({"op": "add_paint"})


def _pixels(s, layer_id):
    layer = next(l for l in s.doc.layers if l.id == layer_id)
    return s.ctx.assets.image(layer.asset)


LEFT = {"shape": "rect", "box": [-1.0, -1.0, 0.0, 1.0]}  # the left half of a square canvas


def test_a_rectangle_covers_its_pixels_and_an_ellipse_less():
    rect = coverage(parse_selection(LEFT), 20, 20, 1.0, ())
    assert rect[:, :10].min() == 1.0 and rect[:, 10:].max() == 0.0
    oval = coverage(parse_selection({"shape": "ellipse", "box": [-1, -1, 1, 1]}), 20, 20, 1.0, ())
    assert oval[10, 10] == 1.0 and oval[0, 0] == 0.0 and 0.6 < oval.mean() < 0.9


def test_bad_selections_are_refused(session):
    layer = _paint_layer(session)
    for bad in [{"shape": "star", "box": [0, 0, 1, 1]}, {"shape": "rect", "box": [0, 0, 1]}, {"shape": "rect", "box": [0, 0, "x", 1]}]:
        with pytest.raises(CommandError):
            session.apply({"op": "clear", "id": layer, "on": "layer", "selection": bad})


def test_fill_paints_a_whole_layer_or_only_the_selection(session):
    layer = _paint_layer(session)
    session.apply({"op": "fill", "id": layer, "on": "layer", "colour": "#ff0000"})
    px = _pixels(session, layer)
    assert (px[..., 0] == 255).all() and (px[..., 3] == 255).all()
    session.apply({"op": "fill", "id": layer, "on": "layer", "colour": "#0000ff", "selection": LEFT})
    px = _pixels(session, layer)
    w = px.shape[1]
    assert px[5, 2].tolist() == [0, 0, 255, 255] and px[5, w - 3].tolist() == [255, 0, 0, 255]


def test_a_linear_gradient_runs_from_its_start_to_its_end(session):
    layer = _paint_layer(session)
    gradient = {"kind": "linear", "from": [-1, 0], "to": [1, 0], "stops": [[0, "#000000"], [1, "#ffffff"]]}
    session.apply({"op": "fill", "id": layer, "on": "layer", "gradient": gradient})
    row = _pixels(session, layer)[10, :, 0].astype(int)
    assert row[0] < 10 and row[-1] > 245 and (np.diff(row) >= 0).all()


def test_delete_clears_the_selection_from_pixels(session):
    layer = _paint_layer(session)
    session.apply({"op": "fill", "id": layer, "on": "layer", "colour": "#ffffff"})
    session.apply({"op": "clear", "id": layer, "on": "layer", "selection": LEFT})
    px = _pixels(session, layer)
    assert px[5, 2, 3] == 0 and px[5, -3, 3] == 255


def test_delete_on_a_mask_hides_the_selection(session):
    cppn = session.doc.layers[0].id
    session.apply({"op": "clear", "id": cppn, "on": "mask", "selection": LEFT})
    mask = session.doc.layers[0].mask
    grey = session.ctx.assets.image(mask.asset)[..., 0]
    assert grey[5, 2] == 0 and grey[5, -3] == 255


def test_a_live_layer_has_no_pixels_to_fill_or_clear(session):
    cppn = session.doc.layers[0].id
    with pytest.raises(CommandError, match="Rasterize"):
        session.apply({"op": "fill", "id": cppn, "on": "layer", "colour": "#ffffff"})


def test_the_brush_stays_inside_the_selection(session):
    layer = _paint_layer(session)
    session.apply({"op": "paint", "id": layer, "on": "layer", "points": [[-0.8, 0.0], [0.8, 0.0]], "size": 0.3, "colour": "#ffffff", "selection": LEFT})
    alpha = _pixels(session, layer)[..., 3]
    h, w = alpha.shape
    assert alpha[h // 2, w // 8] == 255 and alpha[h // 2, w - w // 8] == 0


def test_each_is_one_undo_step(session):
    layer = _paint_layer(session)
    session.apply({"op": "fill", "id": layer, "on": "layer", "colour": "#ffffff"})
    session.undo()
    assert _pixels(session, layer)[..., 3].max() == 0
