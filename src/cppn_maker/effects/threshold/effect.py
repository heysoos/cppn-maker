"""Threshold: pushes brightness (or alpha) to all or nothing around a level."""

from __future__ import annotations

import torch

from ..base import EffectSpec, Param

SPEC = EffectSpec(
    kind="threshold",
    label="Threshold",
    group="Tone",
    help="Turns the picture to black and white, or its transparency to solid and clear, around a level.",
    params=(
        Param("level", "amount", "Level", "The brightness (or opacity) where the switch happens.", 0.5, 0.0, 1.0, icon="threshold"),
        Param("softness", "amount", "Softness", "How gradual the switch is. Zero is a hard edge.", 0.02, 0.0, 0.5),
        Param(
            "channel",
            "choice",
            "Channel",
            "Switch on how bright the picture is, or on how opaque it is.",
            "luma",
            choices=("luma", "alpha"),
        ),
    ),
    training="soft",
    local=True,
    picture="curve",
    training_note="Trains through a smooth step at least 0.05 wide; a hard step has no gradient.",
)

REACH = 0

_LUMA = (0.299, 0.587, 0.114)


def smooth_step(level: float, s: float, v: torch.Tensor) -> torch.Tensor:
    """smoothstep(level - s, level + s, v); with no width (s == 0) a hard step: v >= level reads 1."""
    if s <= 0:
        return (v >= level).to(v.dtype)
    t = ((v - (level - s)) / (2 * s)).clamp(0, 1)
    return t * t * (3 - 2 * t)


def apply(rgba: torch.Tensor, p: dict, soft: bool = False) -> torch.Tensor:
    s = float(p["softness"])
    if soft:
        s = max(s, 0.05)
    level = float(p["level"])
    rgb, a = rgba[..., :3], rgba[..., 3:]
    if int(p["channel"]) == 1:
        a2 = smooth_step(level, s, a)
        return torch.cat([rgb / a.clamp_min(1e-6) * a2, a2], dim=-1)
    straight = rgb / a.clamp_min(1e-6)
    luma = sum(c * straight[..., i : i + 1] for i, c in enumerate(_LUMA))
    v = smooth_step(level, s, luma) * a
    return torch.cat([v, v, v, a], dim=-1)
