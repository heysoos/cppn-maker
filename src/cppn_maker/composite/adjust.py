"""Per-layer colour adjustments. The order below is the written spec the WebGL compositor also follows.

1. invert      c = 1 - c
2. exposure    c = c * 2**e                      (e in stops)
3. contrast    c = (c - 0.5) * (1 + k) + 0.5     (k in [-1, 1])
4. all curve   c = curve(levels(c))              (when it has levels or points)
5. r, g, b     each channel: its own exposure, contrast, levels and curve, as in 2-4
6. saturation  c = lum + (c - lum) * (1 + s)     (s in [-1, 1])
7. hue         rotate c by h degrees about the grey axis (1, 1, 1) / sqrt(3)
8. clamp to [0, 1]
Alpha, before the mask and opacity: the "a" curve's exposure, contrast, levels and points, then clamp.

Levels are [in black, grey, in white, out black, out white]: the input range [in black, in white]
is stretched to [0, 1], raised to 1 / grey (a gamma: above 1 lightens the middle) and laid onto
[out black, out white]. They come before the points, so both live in one lookup table.

A curve is cubic Bezier segments between its points, each point [x, y, l, r, ml, mr]: ml and mr
are the slopes on its left and right, l and r its handle lengths as a fraction of the gap to the
neighbour on that side (0 is a sharp corner). It is evaluated as a lookup table of LUT_SIZE values
over [0, 1], read with linear interpolation; frontend/src/gl/curves.ts builds the same table, and
tests/fixtures/curves.json holds both to it.
"""

from __future__ import annotations

import math
from functools import lru_cache

import torch

from ..document.model import ColorAdjust
from .blend import lum

CURVE_CHANNELS = ("all", "r", "g", "b", "a")
LUT_SIZE = 257
_IDENTITY = ColorAdjust()


def _hue_matrix(degrees: float, like: torch.Tensor) -> torch.Tensor:
    """Rodrigues rotation about (1, 1, 1) / sqrt(3); +120 degrees takes red to green."""
    t = math.radians(degrees)
    c, s = math.cos(t), math.sin(t)
    a = c + (1 - c) / 3
    b = (1 - c) / 3 - s / math.sqrt(3)
    d = (1 - c) / 3 + s / math.sqrt(3)
    return torch.tensor([[a, b, d], [d, a, b], [b, d, a]], dtype=like.dtype, device=like.device)


def _bezier(p0: float, p1: float, p2: float, p3: float, t: float) -> float:
    u = 1.0 - t
    return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3


IDENTITY_POINTS = ((0.0, 0.0, 1 / 3, 1 / 3, 1.0, 1.0), (1.0, 1.0, 1 / 3, 1 / 3, 1.0, 1.0))


def levels_at(v: float, levels) -> float:
    """One input through levels [in black, grey, in white, out black, out white]."""
    ib, grey, iw, ob, ow = levels
    t = min(1.0, max(0.0, (v - ib) / (iw - ib)))
    return ob + (ow - ob) * t ** (1.0 / grey)


@lru_cache(maxsize=64)
def _lut(points: tuple[tuple[float, ...], ...], size: int, levels: tuple[float, ...] | None = None) -> tuple[float, ...]:
    segments = []
    for a, b in zip(points, points[1:]):
        h = b[0] - a[0]
        segments.append((a[0], a[1], a[0] + a[3] * h, a[1] + a[5] * a[3] * h, b[0] - b[2] * h, b[1] - b[4] * b[2] * h, b[0], b[1]))
    out = []
    for k in range(size):
        v = k / (size - 1)
        if levels is not None:
            v = levels_at(v, levels)
        if v <= points[0][0]:
            y = points[0][1]
        elif v >= points[-1][0]:
            y = points[-1][1]
        else:
            i = 0
            while v > points[i + 1][0]:
                i += 1
            x0, y0, x1, y1, x2, y2, x3, y3 = segments[i]
            lo, hi = 0.0, 1.0
            for _ in range(40):  # the segment's x rises with t: find the t that lands on v
                t = (lo + hi) / 2
                if _bezier(x0, x1, x2, x3, t) < v:
                    lo = t
                else:
                    hi = t
            y = _bezier(y0, y1, y2, y3, (lo + hi) / 2)
        out.append(min(1.0, max(0.0, y)))
    return tuple(out)


def curve_lut(points: list[list[float]] | None, size: int = LUT_SIZE, levels: list[float] | None = None) -> list[float]:
    """Levels then the curve through `points`, sampled at size evenly spaced inputs from 0 to 1."""
    pts = tuple(tuple(float(v) for v in p) for p in points) if points else IDENTITY_POINTS
    return list(_lut(pts, size, tuple(float(v) for v in levels) if levels else None))


def _lookup(v: torch.Tensor, points: list[list[float]] | None, levels: list[float] | None = None) -> torch.Tensor:
    table = torch.tensor(curve_lut(points, levels=levels), dtype=v.dtype, device=v.device)
    pos = v.clamp(0.0, 1.0) * (LUT_SIZE - 1)
    i = pos.floor().clamp(max=LUT_SIZE - 2).long()
    frac = pos - i
    return table[i] * (1 - frac) + table[i + 1] * frac


def _tone(v: torch.Tensor, exposure: float, contrast: float, points: list | None, levels: list | None = None) -> torch.Tensor:
    if exposure != 0.0:
        v = v * (2.0**exposure)
    if contrast != 0.0:
        v = (v - 0.5) * (1.0 + contrast) + 0.5
    if points or levels:
        v = _lookup(v, points, levels)
    return v


def _channel(v: torch.Tensor, curve: dict) -> torch.Tensor:
    return _tone(v, curve.get("exposure", 0.0), curve.get("contrast", 0.0), curve.get("points"), curve.get("levels"))


def apply_adjust(rgb: torch.Tensor, adj: ColorAdjust) -> torch.Tensor:
    """(..., 3) -> (..., 3); returns the input untouched when every field is at its default."""
    if adj == _IDENTITY:
        return rgb
    c = rgb
    if adj.invert:
        c = 1.0 - c
    every = adj.curves.get("all", {})
    c = _tone(c, adj.exposure, adj.contrast, every.get("points"), every.get("levels"))
    if any(adj.curves.get(k) for k in "rgb"):
        c = torch.stack([_channel(c[..., i], adj.curves[k]) if adj.curves.get(k) else c[..., i] for i, k in enumerate("rgb")], dim=-1)
    if adj.saturation != 0.0:
        grey = lum(c)
        c = grey + (c - grey) * (1.0 + adj.saturation)
    if adj.hue != 0.0:
        c = c @ _hue_matrix(adj.hue, c).T
    return c.clamp(0.0, 1.0)


def adjust_alpha(alpha: torch.Tensor, adj: ColorAdjust) -> torch.Tensor:
    """(...) -> (...): the alpha curve; the input untouched when there is none."""
    curve = adj.curves.get("a")
    if not curve:
        return alpha
    return _channel(alpha, curve).clamp(0.0, 1.0)
