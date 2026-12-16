"""Gaussian blur: separable, edges clamped, sigma = radius in pixels."""

from __future__ import annotations

import math

import torch
import torch.nn.functional as F

from ..base import EffectSpec, Param

SPEC = EffectSpec(
    kind="blur",
    label="Blur",
    group="Blur",
    help="Softens the picture by averaging each pixel with its neighbours.",
    params=(
        Param(
            "radius",
            "amount",
            "Radius",
            "How far the blur spreads, as a share of the canvas's short side.",
            0.01,
            0.0,
            0.1,
            unit="size",
        ),
    ),
    training="exact",
    local=False,
    picture="split",
)

REACH = {"param": "radius", "factor": 3}


def apply(rgba: torch.Tensor, p: dict, soft: bool = False) -> torch.Tensor:
    sigma = float(p["radius"])
    if sigma < 1e-4:
        return rgba
    n = max(1, math.ceil(3 * sigma))
    k = torch.arange(-n, n + 1, dtype=rgba.dtype, device=rgba.device)
    k = torch.exp(-(k * k) / (2 * sigma * sigma))
    k = k / k.sum()
    x = rgba.permute(2, 0, 1).unsqueeze(0)  # 1, 4, H, W
    h, w = x.shape[-2:]
    # Replicate padding can't exceed the size - 1 in one call, so pad in steps.
    def pad(t, left, right, top, bottom):
        return F.pad(t, (left, right, top, bottom), mode="replicate")

    x = pad(x, n, n, 0, 0) if n < w else torch.cat(
        [x[..., :1].expand(-1, -1, -1, n), x, x[..., -1:].expand(-1, -1, -1, n)], dim=-1
    )
    x = F.conv2d(x, k.view(1, 1, 1, -1).repeat(4, 1, 1, 1), groups=4)
    x = pad(x, 0, 0, n, n) if n < h else torch.cat(
        [x[..., :1, :].expand(-1, -1, n, -1), x, x[..., -1:, :].expand(-1, -1, n, -1)], dim=-2
    )
    x = F.conv2d(x, k.view(1, 1, -1, 1).repeat(4, 1, 1, 1), groups=4)
    return x.squeeze(0).permute(1, 2, 0).contiguous()
