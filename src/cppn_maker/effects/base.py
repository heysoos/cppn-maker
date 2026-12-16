"""The effect module contract: parameter specs, the pixel space, and resolving settings to pixels.

Each effect folder holds effect.py (SPEC, REACH, apply), effect.glsl and icon.svg. Tensors are
(H, W, 4) float32 premultiplied RGBA. apply() gets *resolved* params: see resolve().
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Literal

from ..document.model import Transform
from ..net.coords import Region, pixel_size

GROUPS = ("Blur", "Edges", "Tone", "Alpha", "Distort", "Stylise")

GLSL_PRELUDE = """#version 300 es
precision highp float;
uniform sampler2D uIn;
uniform sampler2D uOrig;
uniform vec2 uSize;
in vec2 vPx;
out vec4 outColor;
vec4 at(vec2 px) { return texture(uIn, clamp(px, vec2(0.5), uSize - 0.5) / uSize); }
vec4 effect();
void main() { outColor = effect(); }
"""


@dataclass(frozen=True)
class Param:
    name: str
    kind: Literal["amount", "choice", "flag", "colour", "point"]
    label: str
    help: str
    default: Any
    min: float | None = None
    max: float | None = None
    choices: tuple[str, ...] = ()
    unit: Literal["size", "angle", "point", None] = None


@dataclass(frozen=True)
class EffectSpec:
    kind: str
    label: str
    group: Literal["Blur", "Edges", "Tone", "Alpha", "Distort", "Stylise"]
    help: str
    params: tuple[Param, ...]
    training: Literal["exact", "soft", "skip"]
    local: bool
    picture: Literal["split", "curve", "handle"]
    training_note: str = ""  # required for "soft" (the surrogate) and "skip" (why left out)


@dataclass(frozen=True)
class Space:
    """Where a layer's pixels sit: the render region and the layer's placement."""

    region: Region
    transform: Transform

    def px(self, size: float) -> float:
        """Canvas units to pixels (a size is a share of the canvas's short side, which spans 2)."""
        return size * 2 * self.transform.scale / pixel_size(self.region)

    def point(self, xy: tuple[float, float]) -> tuple[float, float]:
        """A layer-space point to (col, row) of the region's pixels."""
        t, r = self.transform, self.region
        c, s = math.cos(t.rotation), math.sin(t.rotation)
        x = t.tx + t.scale * (c * xy[0] - s * xy[1])
        y = t.ty + t.scale * (s * xy[0] + c * xy[1])
        dx = (r.x1 - r.x0) / r.width
        dy = (r.y1 - r.y0) / r.height
        return ((x - r.x0) / dx, (y - r.y0) / dy)

    def angle(self, a: float) -> float:
        """A layer-space orientation to the pixel grid's (rows increase with y, so no flip)."""
        return a + self.transform.rotation


def reach_of(reach, params: dict) -> float:
    """How far (canvas units) an effect reads from. 0 = local, "inf" = anywhere."""
    if reach == 0:
        return 0.0
    if reach == "inf":
        return math.inf
    value = reach["factor"] * float(params[reach["param"]])
    if "plus" in reach:
        value += abs(float(params[reach["plus"]]))
    return value


def _hex_to_rgb(value: str) -> tuple[float, float, float]:
    v = value.lstrip("#")
    return tuple(int(v[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def clamp_amount(p: Param, v: float) -> float:
    """An amount held to its parameter's range."""
    v = float(v)
    if p.min is not None:
        v = max(p.min, v)
    if p.max is not None:
        v = min(p.max, v)
    return v


def resolve(spec: EffectSpec, params: dict, space: Space) -> dict:
    """Fill defaults, clamp to ranges and convert by unit, for apply().

    Sizes become pixels, angles pixel-grid orientations, points (col, row); a choice becomes its
    index, a colour "#rrggbb" a float triple, a flag a bool.
    """
    out: dict = {}
    for p in spec.params:
        v = params.get(p.name, p.default)
        if p.kind == "amount":
            v = clamp_amount(p, v)
            if p.unit == "size":
                v = space.px(v)
            elif p.unit == "angle":
                v = space.angle(v)
        elif p.kind == "choice":
            v = p.choices.index(v) if v in p.choices else p.choices.index(p.default)
        elif p.kind == "flag":
            v = bool(v)
        elif p.kind == "colour":
            v = _hex_to_rgb(v)
        elif p.kind == "point":
            v = space.point((float(v[0]), float(v[1])))
        out[p.name] = v
    return out
