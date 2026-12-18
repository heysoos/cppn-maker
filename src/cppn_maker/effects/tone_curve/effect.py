"""Tone curve: exposure, contrast, levels and a point curve for all colours, each of red, green
and blue, and transparency; the layer's old curves and exposure and contrast settings."""

from __future__ import annotations

import torch

from ...composite.adjust import tone
from ..base import EffectSpec, Param

_T = 1 / 3
# a gentle S: a little more contrast, so the effect shows when it is added
S_CURVE = {"all": {"points": [[0.0, 0.0, _T, _T, 0.72, 0.72], [0.25, 0.18, _T, _T, 1.28, 1.28], [0.75, 0.82, _T, _T, 1.28, 1.28], [1.0, 1.0, _T, _T, 0.72, 0.72]]}}

SPEC = EffectSpec(
    kind="tone_curve",
    label="Tone curve",
    group="Colour",
    help="Bends brightness through a curve, with exposure, contrast and levels, for all colours or one channel.",
    params=(
        Param(
            "curves",
            "curves",
            "Curves",
            "A curve for All colours, for R, G and B each, and for A (transparency), with its own levels.",
            S_CURVE,
        ),
    ),
    training="exact",
    local=True,
    picture="curve",
)

REACH = 0


def apply(rgba: torch.Tensor, p: dict, soft: bool = False) -> torch.Tensor:
    a = rgba[..., 3]
    rgb, a2 = tone(rgba[..., :3] / a.clamp_min(1e-6).unsqueeze(-1), a, p["curves"])
    a2 = a2.unsqueeze(-1)
    return torch.cat([rgb * a2, a2], dim=-1)
