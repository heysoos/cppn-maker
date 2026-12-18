"""A text layer's pixels for a region: every glyph drawn by FreeType (through Pillow) at the
resolution being rendered, so type stays sharp at any zoom and in a full-resolution export.

When the layer is not turned and not stretched, glyphs are drawn straight into the output pixels
at their exact (sub-pixel) places. Otherwise they are drawn at twice the output's density in the
text's own frame and sampled four times per output pixel.

The stroke is FreeType's stroker: a band around each outline. Outside: the band at the full width,
under the fill. Centre: half the width each side, over the fill. Inside: the full width, kept only
inside the letters, over the fill.
"""

from __future__ import annotations

import math
import threading
from collections import OrderedDict

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageFont

from ..color import parse_hex_alpha
from ..net.coords import Region
from .fonts import FontIndex, default_index
from .layout import Layout, layout_layer
from .metrics import font_metrics

MIN_GLYPH_PX = 0.5  # glyphs smaller than this are not drawn
MIN_STROKE_PX = 0.02
MAX_TEXELS = 1 << 25  # the most a turned layer's glyph texture may hold

_fonts: OrderedDict[tuple, ImageFont.FreeTypeFont] = OrderedDict()
_fonts_lock = threading.Lock()


def _font(path: str, index: int, size: float) -> ImageFont.FreeTypeFont:
    key = (path, index, round(size, 4))
    with _fonts_lock:
        font = _fonts.get(key)
        if font is not None:
            _fonts.move_to_end(key)
            return font
    font = ImageFont.truetype(path, size=key[2], index=index, layout_engine=ImageFont.Layout.BASIC)
    with _fonts_lock:
        _fonts[key] = font
        while len(_fonts) > 48:
            _fonts.popitem(last=False)
    return font


def _glyph(font, ch: str, fx: float, fy: float, stroke: float) -> tuple[np.ndarray, int, int]:
    mask, (ox, oy) = font.getmask2(ch, "L", anchor="ls", start=(fx, fy), stroke_width=stroke)
    w, h = mask.size
    if w == 0 or h == 0:
        return np.zeros((0, 0), np.float32), ox, oy
    return np.asarray(Image.Image()._new(mask), dtype=np.float32) / 255.0, ox, oy


def _stamp(acc: np.ndarray, a: np.ndarray, x: int, y: int) -> None:
    """Union `a` into `acc` with its top-left corner at (x, y): each glyph over the last, as a
    canvas draws them one by one."""
    h, w = a.shape
    H, W = acc.shape
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, W), min(y + h, H)
    if x0 >= x1 or y0 >= y1:
        return
    sub = a[y0 - y : y1 - y, x0 - x : x1 - x]
    dst = acc[y0:y1, x0:x1]
    dst += sub * (1.0 - dst)


def _draw(lay: Layout, path: str, index: int, size_px: float, to_px, shape: tuple[int, int], stroke_px: float) -> tuple[np.ndarray, np.ndarray | None]:
    """Fill and stroke-band coverage of every glyph, drawn at `size_px` (the em in target pixels),
    each glyph's pen placed at to_px(x, y)."""
    fill = np.zeros(shape, np.float32)
    band = np.zeros(shape, np.float32) if stroke_px >= MIN_STROKE_PX else None
    if size_px < MIN_GLYPH_PX:
        return fill, band
    font = _font(path, index, size_px)
    H, W = shape
    reach = 2.0 * size_px + stroke_px + 2  # how far a glyph's ink may lie from its pen
    for g in lay.glyphs:
        if g.ch.isspace():
            continue
        X, Y = to_px(g.x, g.y)
        if X < -reach or Y < -reach or X > W + reach or Y > H + reach:
            continue
        ix, iy = math.floor(X), math.floor(Y)
        a, ox, oy = _glyph(font, g.ch, X - ix, Y - iy, 0.0)
        _stamp(fill, a, ix + ox, iy + oy)
        if band is not None:
            a, ox, oy = _glyph(font, g.ch, X - ix, Y - iy, stroke_px)
            _stamp(band, a, ix + ox, iy + oy)
    return fill, band


def _colour(hex_: str) -> tuple[np.ndarray, float]:
    r, g, b, a = parse_hex_alpha(hex_)
    return np.array([r, g, b], np.float32), float(a)


def _composite(layer, fill: torch.Tensor, band: torch.Tensor | None) -> torch.Tensor:
    cf, af = _colour(layer.color)
    cf_t = torch.tensor(cf, device=fill.device)
    fa = fill * af
    if band is None:
        rgb = cf_t.expand(*fill.shape, 3)
        return torch.cat([rgb, fa.unsqueeze(-1)], dim=-1).contiguous()
    cs, as_ = _colour(layer.stroke_color)
    cs_t = torch.tensor(cs, device=fill.device)
    if layer.stroke_position == "outside":
        sa = (band + fill - band * fill) * as_  # the band and everything inside it, under the fill
        alpha = fa + sa * (1 - fa)
        rgb = cf_t * fa.unsqueeze(-1) + cs_t * (sa * (1 - fa)).unsqueeze(-1)
    else:
        sa = (band * fill if layer.stroke_position == "inside" else band) * as_  # over the fill
        alpha = sa + fa * (1 - sa)
        rgb = cs_t * sa.unsqueeze(-1) + cf_t * (fa * (1 - sa)).unsqueeze(-1)
    there = alpha > 1e-6
    rgb = torch.where(there.unsqueeze(-1), rgb / alpha.clamp_min(1e-6).unsqueeze(-1), cf_t.expand_as(rgb))
    return torch.cat([rgb, alpha.unsqueeze(-1)], dim=-1).contiguous()


def stroke_radius(layer, px_per_text_px: float) -> float:
    w = layer.stroke_width * px_per_text_px
    return w / 2 if layer.stroke_position == "center" else w


def render_text(layer, canvas, region: Region, device, index: FontIndex | None = None) -> torch.Tensor:
    """(H, W, 4) straight-alpha float32 in [0, 1]."""
    shape = (region.height, region.width)
    face, _ = (index or default_index()).resolve(layer.font, layer.style)
    if face is None or not layer.text or layer.stroke_width < 0:
        return torch.zeros(*shape, 4, device=device)
    lay = layout_layer(layer, font_metrics(face), canvas.dpi)
    t = layer.transform
    unit = canvas.height_px / 2.0  # text pixels in one layer unit
    dx = (region.x1 - region.x0) / region.width
    dy = (region.y1 - region.y0) / region.height
    c, s = math.cos(t.rotation), math.sin(t.rotation)
    a = t.scale / unit
    # text pixels -> output pixel coordinates (pixel edges at whole numbers)
    m = np.array([[a * c / dx, -a * s / dx, (t.tx - region.x0) / dx], [a * s / dy, a * c / dy, (t.ty - region.y0) / dy]])
    f = a / dx  # output pixels per text pixel
    straight = abs(s) < 1e-9 and c > 0 and abs(dx - dy) <= 1e-9 * abs(dx) and layer.hscale == layer.vscale

    if straight:
        fill, band = _draw(
            lay, face.path, face.index, lay.size * layer.vscale * f,
            lambda x, y: (m[0, 0] * x + m[0, 2], m[1, 1] * y + m[1, 2]), shape, stroke_radius(layer, f),
        )
        fill_t = torch.from_numpy(fill).to(device)
        band_t = torch.from_numpy(band).to(device) if band is not None else None
        return _composite(layer, fill_t, band_t)

    # turned or stretched: draw in the text's own frame, then sample it
    inv = np.linalg.inv(np.vstack([m, [0, 0, 1]]))[:2]
    corners = np.array([[0, 0, 1], [region.width, 0, 1], [0, region.height, 1], [region.width, region.height, 1]], float)
    seen = corners @ inv.T
    reach = lay.size * max(layer.hscale, layer.vscale) + layer.stroke_width
    bx0, by0, bx1, by1 = lay.bounds
    bx0, by0 = max(bx0 - reach, seen[:, 0].min()), max(by0 - reach, seen[:, 1].min())
    bx1, by1 = min(bx1 + reach, seen[:, 0].max()), min(by1 + reach, seen[:, 1].max())
    if bx0 >= bx1 or by0 >= by1:
        return torch.zeros(*shape, 4, device=device)
    density = 2.0 * abs(f) * max(1.0, layer.hscale / layer.vscale)  # texels per text pixel, down
    fyt = density
    fxt = density * layer.vscale / layer.hscale
    texels = (bx1 - bx0) * fxt * (by1 - by0) * fyt
    if texels > MAX_TEXELS:
        shrink = math.sqrt(MAX_TEXELS / texels)
        fxt, fyt = fxt * shrink, fyt * shrink
    tw, th = max(1, math.ceil((bx1 - bx0) * fxt)), max(1, math.ceil((by1 - by0) * fyt))
    fill, band = _draw(
        lay, face.path, face.index, lay.size * layer.vscale * fyt,
        lambda x, y: ((x - bx0) * fxt, (y - by0) * fyt), (th, tw), stroke_radius(layer, fyt),
    )
    tex = torch.from_numpy(np.stack([fill, band if band is not None else fill])).to(device).unsqueeze(0)
    # four taps per output pixel, at the centres of its quarters
    sub_x = (torch.arange(region.width * 2, dtype=torch.float64) + 0.5) / 2
    sub_y = (torch.arange(region.height * 2, dtype=torch.float64) + 0.5) / 2
    py, px = torch.meshgrid(sub_y, sub_x, indexing="ij")
    tx = inv[0, 0] * px + inv[0, 1] * py + inv[0, 2]
    ty = inv[1, 0] * px + inv[1, 1] * py + inv[1, 2]
    gx = ((tx - bx0) * fxt / tw) * 2 - 1
    gy = ((ty - by0) * fyt / th) * 2 - 1
    grid = torch.stack([gx, gy], dim=-1).to(device=device, dtype=torch.float32).unsqueeze(0)
    sampled = F.grid_sample(tex, grid, mode="bilinear", padding_mode="zeros", align_corners=False)
    sampled = F.avg_pool2d(sampled, 2)[0]
    return _composite(layer, sampled[0], sampled[1] if band is not None else None)
