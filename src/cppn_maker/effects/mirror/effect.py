"""Mirror: one side of a line reflected over the other, or a wedge repeated around a point (kaleidoscope)."""

from __future__ import annotations

import math

import torch

from ..base import EffectSpec, Param, pixel_centres, sample_at

SPEC = EffectSpec(
    kind="mirror",
    label="Mirror",
    group="Distort",
    help="Reflects one side of a line over the other, or repeats a wedge around a point like a kaleidoscope.",
    params=(
        Param("centre", "point", "Centre", "A point the mirror line, or the wedges, pass through.", (0.0, 0.0), unit="point"),
        Param(
            "angle",
            "amount",
            "Angle",
            "Which way the mirror line leans. At 0 it stands upright and the right side is reflected over the left.",
            0.0,
            0.0,
            6.2832,
            unit="angle",
        ),
        Param(
            "segments",
            "amount",
            "Segments",
            "How many mirrored pairs of wedges there are. 1 is a single mirror line.",
            1,
            1,
            12,
            step=1,
        ),
    ),
    training="exact",
    local=False,
    picture="handle",
)

REACH = "inf"


def apply(rgba: torch.Tensor, p: dict, soft: bool = False) -> torch.Tensor:
    cx, cy = p["centre"]
    xs, ys = pixel_centres(rgba)
    dx, dy = xs - cx, ys - cy
    n = int(round(float(p["segments"])))
    if n <= 1:  # one line: the side its normal points to reads from the other (exact, no trigonometry per pixel)
        nx, ny = math.cos(float(p["angle"])), math.sin(float(p["angle"]))
        d = (dx * nx + dy * ny).clamp(min=0)
        return sample_at(rgba, xs - 2 * d * nx, ys - 2 * d * ny)
    wedge = math.pi / n
    # the mirror lines sit at start + k * wedge; the side at 0..wedge from `start` is the one kept
    start = float(p["angle"]) + math.pi / 2
    r = torch.sqrt(dx * dx + dy * dy)
    phi = torch.atan2(dy, dx) - start
    phi = phi - 2 * wedge * torch.floor(phi / (2 * wedge))  # 0..2*wedge
    phi = wedge - (phi - wedge).abs()  # folded back to 0..wedge
    a = start + phi
    return sample_at(rgba, cx + r * torch.cos(a), cy + r * torch.sin(a))
