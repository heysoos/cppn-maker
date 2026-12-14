"""Where a training step looks.

By default a step evaluates the layer on an even grid over the whole canvas. Two other ways,
both asked for in the training settings:

- a grid fitted to the part of the canvas the targets cover (`focus`), so the same number of
  pixels looks at that part more closely;
- points scattered over that part, more of them where the targets have detail (`detail`,
  `density`, `draw`), each compared with the target read at the very same place (`to_document`
  for the network, `read` for the target).

Positions here are in pixels of a grid: (x, y), with a pixel's centre at +0.5.
"""

from __future__ import annotations

import math

import torch
import torch.nn.functional as F

from ..document.model import Canvas
from ..net.coords import Region, canvas_region, subregion

MAX_ZOOM = 8.0  # a fitted grid looks at most this many times closer than the whole-canvas grid
FLOOR = 0.05  # at full emphasis, flat parts of a target still get this share of an even spread


def focus(canvas: Canvas, cover: torch.Tensor, width: int, height: int, max_zoom: float = MAX_ZOOM) -> tuple[Region, tuple[int, int, int, int] | None]:
    """The grid for the part of the canvas `cover` marks, its long side about that of a
    `width` x `height` grid over the whole canvas.

    `cover` is (h, w) bool on any grid over the whole canvas. Returns the region and
    (whole width, whole height, x0, y0): the region is that rectangle of a grid of the whole
    canvas at the closer scale, so its pixels are pixels of that grid. None with the whole-canvas
    region when there is nothing to fit to, or the targets cover everything."""
    whole = canvas_region(canvas, width, height)
    if not bool(cover.any()):
        return whole, None
    ch, cw = cover.shape
    xs = torch.nonzero(cover.any(dim=0)).flatten()
    ys = torch.nonzero(cover.any(dim=1)).flatten()
    # the box as fractions of the canvas, with a pixel of that grid to spare on every side
    fx0, fx1 = max(0, int(xs[0]) - 1) / cw, min(cw, int(xs[-1]) + 2) / cw
    fy0, fy1 = max(0, int(ys[0]) - 1) / ch, min(ch, int(ys[-1]) + 2) / ch
    if fx0 == 0 and fy0 == 0 and fx1 == 1 and fy1 == 1:
        return whole, None
    zoom = min(max_zoom, max(width, height) / max((fx1 - fx0) * width, (fy1 - fy0) * height))
    wv, hv = round(width * zoom), round(height * zoom)
    x0, y0 = math.floor(fx0 * wv), math.floor(fy0 * hv)
    w = max(2, min(wv, math.ceil(fx1 * wv)) - x0)
    h = max(2, min(hv, math.ceil(fy1 * hv)) - y0)
    x0, y0 = min(x0, wv - w), min(y0, hv - h)
    return subregion(canvas_region(canvas, wv, hv), x0, y0, w, h), (wv, hv, x0, y0)


def detail(picture: torch.Tensor) -> torch.Tensor:
    """(H, W, C) -> (H, W): how much the picture changes around each pixel, smoothed a little
    so the surroundings of an edge count too."""
    p = picture.permute(2, 0, 1)[None]
    across = F.pad((p[..., :, 1:] - p[..., :, :-1]).abs(), (0, 1, 0, 0))
    down = F.pad((p[..., 1:, :] - p[..., :-1, :]).abs(), (0, 0, 0, 1))
    change = (across + down).mean(dim=1, keepdim=True)
    k = max(3, (min(picture.shape[:2]) // 16) | 1)
    return F.avg_pool2d(change, k, stride=1, padding=k // 2, count_include_pad=False)[0, 0]


def density(cover: torch.Tensor, detail_map: torch.Tensor, emphasis: float) -> torch.Tensor:
    """(H, W): how likely a point is to land on each pixel. Nothing outside `cover`; inside it,
    `emphasis` 0 spreads points evenly and 1 follows the detail (flat parts keep a small share)."""
    cover = cover.to(detail_map.dtype)
    e = (1.0 - FLOOR) * min(1.0, max(0.0, emphasis))
    mean = (detail_map * cover).sum() / cover.sum().clamp_min(1e-8)
    return cover * ((1.0 - e) + e * detail_map / mean.clamp_min(1e-8))


def draw(density_map: torch.Tensor, n: int) -> torch.Tensor:
    """(n, 2) positions drawn from the density: a pixel by its share, then anywhere inside it."""
    h, w = density_map.shape
    flat = density_map.flatten()
    if not bool(flat.sum() > 0):
        flat = torch.ones_like(flat)
    index = torch.multinomial(flat, n, replacement=True)
    cell = torch.stack([index % w, index // w], dim=1).to(torch.float32)
    return cell + torch.rand(n, 2, device=density_map.device)


def to_document(region: Region, points: torch.Tensor) -> torch.Tensor:
    """Positions on the region's grid -> document coordinates, as region_grid gives for pixel centres."""
    dx = (region.x1 - region.x0) / region.width
    dy = (region.y1 - region.y0) / region.height
    xy = points.to(torch.float64) * torch.tensor([dx, dy], dtype=torch.float64, device=points.device)
    return (xy + torch.tensor([region.x0, region.y0], dtype=torch.float64, device=points.device)).to(torch.float32)


def read(planes: torch.Tensor, points: torch.Tensor) -> torch.Tensor:
    """(H, W, C) read at (n, 2) positions -> (n, C): the pixel's value at its centre, a blend of
    the nearest pixels in between."""
    h, w = planes.shape[:2]
    grid = (points / torch.tensor([w, h], dtype=points.dtype, device=points.device)) * 2.0 - 1.0
    out = F.grid_sample(planes.permute(2, 0, 1)[None], grid[None, :, None, :], mode="bilinear", padding_mode="border", align_corners=False)
    return out[0, :, :, 0].T
