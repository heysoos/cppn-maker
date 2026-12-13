import numpy as np
import pytest
import torch
from PIL import Image

from cppn_maker.composite.compositor import composite_region, flatten, layer_rgba, parse_hex
from cppn_maker.document.model import Canvas, ColorAdjust, Document, Mask, Transform
from cppn_maker.factory import new_cppn_layer, new_image_layer, random_document
from cppn_maker.net.coords import canvas_region, iter_tiles
from cppn_maker.render.layer import RenderCancelled, render_layer

CANVAS = Canvas(40, 40)
REGION = canvas_region(CANVAS)
_counter = iter(range(10_000))


def _flat(ctx, tmp_path, rgb, alpha=255):
    """An image layer of one flat colour covering the (square) canvas."""
    path = tmp_path / f"flat{next(_counter)}.png"
    Image.fromarray(np.full((4, 4, 4), (*rgb, alpha), np.uint8)).save(path)
    return new_image_layer("flat", ctx.assets.add_file(path))


def test_single_opaque_layer_is_unchanged(ctx):
    layer = new_cppn_layer("a", 3, widths=[32, 16, 8], z_dim=4)
    out = composite_region(Document(CANVAS, [layer]), REGION, ctx)
    assert out.shape == (40, 40, 4)
    assert (out - render_layer(layer, CANVAS, REGION, ctx)).abs().max() <= 1e-6


def test_hidden_layers_are_skipped(ctx, tmp_path):
    bottom, top = _flat(ctx, tmp_path, (10, 200, 30)), _flat(ctx, tmp_path, (255, 255, 255))
    top.visible = False
    out = composite_region(Document(CANVAS, [bottom, top]), REGION, ctx)
    assert torch.equal(out, composite_region(Document(CANVAS, [bottom]), REGION, ctx))


def test_normal_at_half_opacity_mixes_evenly(ctx, tmp_path):
    top = _flat(ctx, tmp_path, (255, 255, 255))
    top.opacity = 0.5
    out = composite_region(Document(CANVAS, [_flat(ctx, tmp_path, (0, 0, 0)), top]), REGION, ctx)
    assert out[20, 20].tolist() == pytest.approx([0.5, 0.5, 0.5, 1.0], abs=0.01)


def test_half_opacity_over_nothing_keeps_colour_and_halves_alpha(ctx, tmp_path):
    top = _flat(ctx, tmp_path, (255, 0, 0))
    top.opacity = 0.5
    out = composite_region(Document(CANVAS, [top]), REGION, ctx)
    assert out[20, 20].tolist() == pytest.approx([1.0, 0.0, 0.0, 0.5], abs=0.01)


def test_multiply_of_two_mid_greys(ctx, tmp_path):
    top = _flat(ctx, tmp_path, (128, 128, 128))
    top.blend = "multiply"
    out = composite_region(Document(CANVAS, [_flat(ctx, tmp_path, (128, 128, 128)), top]), REGION, ctx)
    assert out[20, 20].tolist() == pytest.approx([0.252, 0.252, 0.252, 1.0], abs=0.002)


def test_order_matters(ctx, tmp_path):
    red, blue = _flat(ctx, tmp_path, (255, 0, 0)), _flat(ctx, tmp_path, (0, 0, 255))
    a = composite_region(Document(CANVAS, [red, blue]), REGION, ctx)
    b = composite_region(Document(CANVAS, [blue, red]), REGION, ctx)
    assert a[20, 20].tolist() == pytest.approx([0, 0, 1, 1], abs=0.01)
    assert b[20, 20].tolist() == pytest.approx([1, 0, 0, 1], abs=0.01)


def test_blend_over_transparent_backdrop_shows_source(ctx, tmp_path):
    layer = _flat(ctx, tmp_path, (200, 100, 50))
    layer.blend = "multiply"
    out = composite_region(Document(CANVAS, [layer]), REGION, ctx)
    assert out[20, 20].tolist() == pytest.approx([200 / 255, 100 / 255, 50 / 255, 1.0], abs=0.01)


def test_blend_over_half_transparent_backdrop_follows_the_w3c_formula(ctx, tmp_path):
    bottom, top = _flat(ctx, tmp_path, (255, 255, 255), alpha=128), _flat(ctx, tmp_path, (128, 128, 128))
    top.blend = "multiply"
    out = composite_region(Document(CANVAS, [bottom, top]), REGION, ctx)
    ab, cs = 128 / 255, 128 / 255
    expected = (1 - ab) * cs + ab * (1.0 * cs)   # Cm; the top is opaque, so Co = Cm and alpha = 1
    assert out[20, 20].tolist() == pytest.approx([expected] * 3 + [1.0], abs=0.01)


def test_mask_scales_alpha(ctx, tmp_path):
    layer = _flat(ctx, tmp_path, (255, 0, 0))
    grey = tmp_path / "grey.png"
    Image.new("L", (4, 4), 128).save(grey)
    layer.mask = Mask(asset=ctx.assets.add_file(grey), transform=Transform())
    out = composite_region(Document(CANVAS, [layer]), REGION, ctx)
    assert out[20, 20].tolist() == pytest.approx([1.0, 0.0, 0.0, 128 / 255], abs=0.01)


def test_colour_adjust_is_applied_before_blending(ctx, tmp_path):
    layer = _flat(ctx, tmp_path, (0, 0, 0))
    layer.adjust = ColorAdjust(invert=True)
    out = composite_region(Document(CANVAS, [layer]), REGION, ctx)
    assert out[20, 20].tolist() == pytest.approx([1.0, 1.0, 1.0, 1.0], abs=0.01)


def test_empty_and_fully_transparent_documents_are_clean(ctx, tmp_path):
    hidden = _flat(ctx, tmp_path, (255, 0, 0))
    hidden.visible = False
    docs = (
        Document(CANVAS, []),
        Document(CANVAS, [_flat(ctx, tmp_path, (255, 0, 0), alpha=0)]),
        Document(CANVAS, [hidden]),
    )
    for doc in docs:
        out = composite_region(doc, REGION, ctx)
        assert out.shape == (40, 40, 4)
        assert not torch.isnan(out).any() and out.abs().max() == 0


def test_composite_tiled_equals_untiled(ctx):
    doc = random_document(300, 200, 3, seed=1, preset="tiny")
    region = canvas_region(doc.canvas)
    full = composite_region(doc, region, ctx)
    out = torch.zeros_like(full)
    for px0, py0, sub in iter_tiles(region, 64):
        out[py0 : py0 + sub.height, px0 : px0 + sub.width] = composite_region(doc, sub, ctx)
    assert (out - full).abs().max() <= 1e-4


def test_composite_can_be_cancelled(ctx):
    doc = random_document(300, 200, 2, seed=1, preset="tiny")
    ctx.chunk_px = 4096
    with pytest.raises(RenderCancelled):
        composite_region(doc, canvas_region(doc.canvas), ctx, should_cancel=lambda: True)


def test_flatten_over_white_and_colour():
    rgba = torch.tensor([[[1.0, 0.0, 0.0, 0.0], [1.0, 0.0, 0.0, 1.0], [0.0, 0.0, 0.0, 0.5]]])
    white = flatten(rgba, None)
    assert white.shape == (1, 3, 3)
    assert white[0, 0].tolist() == [1.0, 1.0, 1.0]
    assert white[0, 1].tolist() == [1.0, 0.0, 0.0]
    assert white[0, 2].tolist() == pytest.approx([0.5, 0.5, 0.5])
    assert flatten(rgba, "#0000ff")[0, 0].tolist() == pytest.approx([0.0, 0.0, 1.0])


def test_parse_hex():
    assert parse_hex("#ff8000") == pytest.approx((1.0, 128 / 255, 0.0))
    with pytest.raises(ValueError):
        parse_hex("blue")


def test_layer_rgba_without_opacity_keeps_full_alpha(ctx, tmp_path):
    layer = _flat(ctx, tmp_path, (255, 0, 0))
    layer.opacity = 0.3
    assert layer_rgba(layer, CANVAS, REGION, ctx)[20, 20, 3].item() == pytest.approx(0.3, abs=0.01)
    assert layer_rgba(layer, CANVAS, REGION, ctx, bake_opacity=False)[20, 20, 3].item() == pytest.approx(1.0, abs=0.01)
