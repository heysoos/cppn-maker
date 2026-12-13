"""Per-layer colour adjustments. The order below is the written spec the WebGL compositor also follows.

1. invert      c = 1 - c
2. exposure    c = c * 2**e                      (e in stops)
3. contrast    c = (c - 0.5) * (1 + k) + 0.5     (k in [-1, 1])
4. saturation  c = lum + (c - lum) * (1 + s)     (s in [-1, 1])
5. hue         rotate c by h degrees about the grey axis (1, 1, 1) / sqrt(3)
6. clamp to [0, 1]
"""

from __future__ import annotations

import math

import torch

from ..document.model import ColorAdjust
from .blend import lum

_IDENTITY = ColorAdjust()


def _hue_matrix(degrees: float, like: torch.Tensor) -> torch.Tensor:
    """Rodrigues rotation about (1, 1, 1) / sqrt(3); +120 degrees takes red to green."""
    t = math.radians(degrees)
    c, s = math.cos(t), math.sin(t)
    a = c + (1 - c) / 3
    b = (1 - c) / 3 - s / math.sqrt(3)
    d = (1 - c) / 3 + s / math.sqrt(3)
    return torch.tensor([[a, b, d], [d, a, b], [b, d, a]], dtype=like.dtype, device=like.device)


def apply_adjust(rgb: torch.Tensor, adj: ColorAdjust) -> torch.Tensor:
    """(..., 3) -> (..., 3); returns the input untouched when every field is at its default."""
    if adj == _IDENTITY:
        return rgb
    c = rgb
    if adj.invert:
        c = 1.0 - c
    if adj.exposure != 0.0:
        c = c * (2.0**adj.exposure)
    if adj.contrast != 0.0:
        c = (c - 0.5) * (1.0 + adj.contrast) + 0.5
    if adj.saturation != 0.0:
        grey = lum(c)
        c = grey + (c - grey) * (1.0 + adj.saturation)
    if adj.hue != 0.0:
        c = c @ _hue_matrix(adj.hue, c).T
    return c.clamp(0.0, 1.0)
