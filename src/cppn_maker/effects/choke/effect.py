"""Choke / spread: moves the edge of the shape (its transparency) inwards or outwards."""

from __future__ import annotations

import math

import torch

from ..base import EffectSpec, Param
from ..blur.effect import gaussian

SPEC = EffectSpec(
    kind="choke",
    label="Choke / spread",
    group="Alpha",
    help="Shrinks (negative) or grows (positive) the shape's edge, keeping it crisp. Smooth rounds corners.",
    params=(
        Param(
            "amount",
            "amount",
            "Amount",
            "How far the edge moves, as a share of the canvas's short side. Negative chokes, positive spreads.",
            -0.005,
            -0.05,
            0.05,
            unit="size",
        ),
        Param(
            "smooth",
            "amount",
            "Smooth",
            "How much the edge is rounded, as a share of the canvas's short side.",
            0.004,
            0.001,
            0.05,
            unit="size",
        ),
    ),
    training="exact",
    local=False,
    picture="split",
)

REACH = {"param": "smooth", "factor": 3, "plus": "amount"}

MIN_SIGMA = 1e-4  # pixels: a smaller blur is no blur, and the level would divide by it
BAND = 0.1  # half-width of the smoothstep that sharpens the blurred edge again


def level_for(amount_px: float, sigma: float) -> float:
    """The blurred alpha at which the edge sits so that a straight edge moves outwards by amount_px:
    the standard normal CDF at -amount / sigma."""
    sigma = max(sigma, MIN_SIGMA)
    return 0.5 * (1.0 + math.erf(-amount_px / sigma / math.sqrt(2.0)))


def apply(rgba: torch.Tensor, p: dict, soft: bool = False) -> torch.Tensor:
    sigma = max(float(p["smooth"]), MIN_SIGMA)
    b = gaussian(rgba, sigma)
    level = level_for(float(p["amount"]), sigma)
    a = b[..., 3:]
    t = ((a - (level - BAND)) / (2 * BAND)).clamp(0, 1)
    a2 = t * t * (3 - 2 * t)
    rgb = b[..., :3] / a.clamp_min(1e-4) * a2
    return torch.cat([torch.minimum(rgb, a2), a2], dim=-1)
