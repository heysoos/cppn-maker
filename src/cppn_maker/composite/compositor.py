"""Composite the document's layers over a region, in PyTorch.

Used for export and (later) for training through the composite. The WebGL compositor in the UI
must produce the same result. For each visible layer, bottom first, with backdrop (Cb, ab):

    Cm = (1 - ab) * Cs + ab * B(Cb, Cs)
    ao = as + ab * (1 - as)
    Co = (as * Cm + (1 - as) * ab * Cb) / ao        (Co = 0 where ao = 0)

where Cs is the layer colour after its colour adjustments and as = layer alpha * mask * opacity.

Layers marked `mask_below` are not drawn. The run of them directly above a layer is flattened by
the same rule, and the result's alpha * brightness multiplies that layer's alpha.
"""

from __future__ import annotations

from collections.abc import Callable

import torch

from ..color import parse_hex
from ..document.model import Canvas, Document, Layer
from ..net.coords import Region
from ..render.layer import RenderContext, render_layer, render_mask
from .adjust import apply_adjust
from .blend import BLEND_FUNCS

__all__ = ["composite_region", "flatten", "groups", "layer_rgba", "parse_hex"]


def groups(layers: list[Layer]):
    """Each drawn layer with the layers above it that are its mask, bottom first."""
    i = 0
    while i < len(layers):
        j = i + 1
        while j < len(layers) and layers[j].mask_below:
            j += 1
        if not layers[i].mask_below:  # a mask layer with nothing below it masks nothing and is not drawn
            yield layers[i], layers[i + 1 : j]
        i = j


def _over(cb: torch.Tensor, ab: torch.Tensor, src: torch.Tensor, blend: str) -> tuple[torch.Tensor, torch.Tensor]:
    cs, a_s = src[..., :3], src[..., 3:4]
    cm = (1.0 - ab) * cs + ab * BLEND_FUNCS[blend](cb, cs)
    ao = a_s + ab * (1.0 - a_s)
    co = (a_s * cm + (1.0 - a_s) * ab * cb) / ao.clamp_min(1e-8)
    return torch.where(ao > 0, co, torch.zeros_like(co)), ao


def clip_value(masks: list[Layer], canvas: Canvas, region: Region, ctx: RenderContext, should_cancel=None) -> torch.Tensor | None:
    """(H, W) in [0, 1] from the mask layers above a layer, or None when none of them is showing."""
    showing = [m for m in masks if m.visible and m.opacity > 0.0]
    if not showing:
        return None
    cb = torch.zeros(region.height, region.width, 3, dtype=torch.float32, device=ctx.device)
    ab = torch.zeros(region.height, region.width, 1, dtype=torch.float32, device=ctx.device)
    for m in showing:
        cb, ab = _over(cb, ab, layer_rgba(m, canvas, region, ctx, should_cancel=should_cancel), m.blend)
    return cb.mean(dim=-1) * ab[..., 0]


def layer_rgba(
    layer: Layer,
    canvas: Canvas,
    region: Region,
    ctx: RenderContext,
    bake_opacity: bool = True,
    should_cancel: Callable[[], bool] | None = None,
) -> torch.Tensor:
    """(H, W, 4): colour after adjustments; alpha = layer alpha * mask (* opacity when bake_opacity)."""
    rgba = render_layer(layer, canvas, region, ctx, should_cancel)
    rgb = apply_adjust(rgba[..., :3], layer.adjust)
    alpha = rgba[..., 3]
    mask = render_mask(layer, canvas, region, ctx)
    if mask is not None:
        alpha = alpha * mask
    if bake_opacity and layer.opacity != 1.0:
        alpha = alpha * layer.opacity
    return torch.cat([rgb, alpha.unsqueeze(-1)], dim=-1)


def composite_region(
    doc: Document,
    region: Region,
    ctx: RenderContext,
    should_cancel: Callable[[], bool] | None = None,
    target: bool = False,
) -> torch.Tensor:
    """(H, W, 4) straight-alpha composite of the visible layers; transparent where nothing shows.

    The picture is made of the layers not marked as target; `target=True` composites the marked
    ones instead: the image a layer can be trained toward.
    """
    cb = torch.zeros(region.height, region.width, 3, dtype=torch.float32, device=ctx.device)
    ab = torch.zeros(region.height, region.width, 1, dtype=torch.float32, device=ctx.device)
    for layer, masks in groups(doc.layers):
        if not layer.visible or layer.opacity <= 0.0 or layer.target != target:
            continue
        src = layer_rgba(layer, doc.canvas, region, ctx, should_cancel=should_cancel)
        clip = clip_value(masks, doc.canvas, region, ctx, should_cancel)
        if clip is not None:
            src = torch.cat([src[..., :3], src[..., 3:4] * clip.unsqueeze(-1)], dim=-1)
        cb, ab = _over(cb, ab, src, layer.blend)
    return torch.cat([cb, ab], dim=-1)


def thumbnail(doc: Document, ctx: RenderContext, long_side: int = 256):
    """(h, w, 3) uint8 numpy preview of the flattened document."""
    from ..net.coords import canvas_region

    c = doc.canvas
    scale = long_side / max(c.width_px, c.height_px)
    w, h = max(1, round(c.width_px * scale)), max(1, round(c.height_px * scale))
    rgb = flatten(composite_region(doc, canvas_region(c, w, h), ctx), c.background)
    return torch.round(rgb.clamp(0, 1) * 255).cpu().numpy().astype("uint8")


def flatten(rgba: torch.Tensor, background: str | None) -> torch.Tensor:
    """(H, W, 4) -> (H, W, 3) over the background colour; None means white."""
    bg = torch.tensor(parse_hex(background) if background else (1.0, 1.0, 1.0), dtype=rgba.dtype, device=rgba.device)
    alpha = rgba[..., 3:4]
    return rgba[..., :3] * alpha + bg * (1.0 - alpha)
