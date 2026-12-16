"""Each effect's GLSL (the live canvas) must agree with its torch apply() (render, export, training)."""

import math

import numpy as np
import pytest
import torch

from cppn_maker.document.model import Transform
from cppn_maker.effects import registry
from cppn_maker.effects.base import Space, resolve
from cppn_maker.net.coords import Region

from test_effects import KINDS, ref_image, space_for

moderngl = pytest.importorskip("moderngl")

TOL = 2 / 255
VERTEX = """#version 330
in vec2 pos;
uniform vec2 uSize;
out vec2 vPx;
void main() { gl_Position = vec4(pos, 0.0, 1.0); vPx = (pos * 0.5 + 0.5) * uSize; }
"""


@pytest.fixture(scope="module")
def ctx():
    try:
        c = moderngl.create_standalone_context()
    except Exception as e:  # no GL driver, headless CI
        pytest.skip(f"no standalone OpenGL context: {e}")
    yield c
    c.release()


def _fragment(src: str) -> str:
    return src.replace("#version 300 es", "#version 330", 1)


def _set(prog, name: str, value) -> None:
    if name not in prog:  # the compiler dropped an unused uniform
        return
    u = prog[name]
    if isinstance(value, bool):
        value = int(value)
    if isinstance(value, (list, tuple)):
        value = tuple(float(v) for v in value)
    elif u.fmt.endswith("i") or u.fmt.endswith("I"):
        value = int(value)
    else:
        value = float(value)
    u.value = value


def run_glsl(ctx, passes: list[str], rgba: np.ndarray, uniforms: dict) -> np.ndarray:
    """Run an effect's passes over (H, W, 4) float32 RGBA; row 0 of the array is row 0 of the output.

    Textures are RGBA32F, LINEAR, CLAMP_TO_EDGE. Each pass reads the previous pass as uIn;
    uOrig stays the effect's input.
    """
    h, w = rgba.shape[:2]
    quad = ctx.buffer(np.array([-1, -1, 1, -1, -1, 1, 1, 1], dtype="f4").tobytes())

    def texture(data: bytes | None) -> "moderngl.Texture":
        t = ctx.texture((w, h), 4, data, dtype="f4")
        t.filter = (moderngl.LINEAR, moderngl.LINEAR)
        t.repeat_x = t.repeat_y = False
        return t

    orig = texture(np.ascontiguousarray(rgba, dtype="f4").tobytes())
    current = orig
    for src in passes:
        prog = ctx.program(vertex_shader=VERTEX, fragment_shader=_fragment(src))
        vao = ctx.simple_vertex_array(prog, quad, "pos")
        out = texture(None)
        fbo = ctx.framebuffer(color_attachments=[out])
        fbo.use()
        ctx.viewport = (0, 0, w, h)
        current.use(0)
        orig.use(1)
        _set(prog, "uIn", 0)
        _set(prog, "uOrig", 1)
        _set(prog, "uSize", (w, h))
        for name, value in uniforms.items():
            _set(prog, name, value)
        vao.render(moderngl.TRIANGLE_STRIP)
        current = out
    return np.frombuffer(current.read(), dtype="f4").reshape(h, w, 4).copy()


def _uniforms(mod, params: dict, space: Space) -> dict:
    return {f"p_{k}": v for k, v in resolve(mod.SPEC, params, space).items()}


def _max_params(mod) -> dict:
    """Every amount at its maximum, choices at their last option, flags flipped; the rest default."""
    out = {}
    for p in mod.SPEC.params:
        if p.kind == "amount" and p.max is not None:
            out[p.name] = p.max
        elif p.kind == "choice":
            out[p.name] = p.choices[-1]
        elif p.kind == "flag":
            out[p.name] = not p.default
    return out


def _check(ctx, kind: str, space: Space, only: dict | None = None) -> None:
    mod = registry.effects()[kind]
    passes = registry.split_passes((registry.folder_of(kind) / "effect.glsl").read_text(encoding="utf-8"))
    x = ref_image()
    for params in ((only,) if only is not None else ({}, _max_params(mod))):
        want = mod.apply(x, resolve(mod.SPEC, params, space)).numpy()
        got = run_glsl(ctx, passes, x.numpy(), _uniforms(mod, params, space))
        err = float(np.abs(got - want).max())
        assert err <= TOL, f"{kind} {params}: GLSL differs from torch by {err:.4f} (limit {TOL:.4f})"


@pytest.mark.parametrize("kind", KINDS)
def test_glsl_compiles(ctx, kind):
    src = (registry.folder_of(kind) / "effect.glsl").read_text(encoding="utf-8")
    passes = registry.split_passes(src)
    assert passes
    for p in passes:
        ctx.program(vertex_shader=VERTEX, fragment_shader=_fragment(p))


@pytest.mark.parametrize("kind", KINDS)
def test_parity(ctx, kind):
    _check(ctx, kind, space_for())


@pytest.mark.parametrize("kind", KINDS)
def test_parity_transformed(ctx, kind):
    base = space_for()
    _check(ctx, kind, Space(base.region, Transform(tx=0.2, ty=-0.1, rotation=0.5, scale=1.5)))


def test_parity_large_radius(ctx):
    """Blur far past 16 taps a side (n around 60): its bounded, interpolated taps agree too."""
    base = space_for()
    space = Space(base.region, Transform(scale=4.2))
    mod = registry.effects()["blur"]
    sigma = resolve(mod.SPEC, {"radius": 0.1}, space)["radius"]
    assert math.ceil(3 * sigma) > 50
    _check(ctx, "blur", space)


def test_parity_large_radius_sharpen(ctx):
    """Sharpen's inner blur uses the same bounded taps, so it agrees far past 16 taps a side too."""
    base = space_for()
    space = Space(base.region, Transform(scale=4.2))
    mod = registry.effects()["sharpen"]
    sigma = resolve(mod.SPEC, {"radius": 0.05}, space)["radius"]
    assert math.ceil(3 * sigma) > 16
    _check(ctx, "sharpen", space)


def test_parity_wide_edges(ctx):
    """Edges at a width of about 0.05 on a scaled layer: the wide Sobel taps agree too."""
    base = space_for()
    _check(ctx, "edges", Space(base.region, Transform(scale=4.2)), {"width": 0.05})


def test_parity_choke_spread_and_choke(ctx):
    """Choke at a move many times its smoothing, both ways: the widened blur and level agree."""
    base = space_for()
    space = Space(base.region, Transform(scale=4.0))
    _check(ctx, "choke", space, {"amount": 0.02})
    _check(ctx, "choke", space, {"amount": -0.02})


def test_parity_distort_off_centre(ctx):
    """Twirl and mirror with a centre off the middle and an angle, on a placed layer."""
    base = space_for()
    space = Space(base.region, Transform(tx=0.2, ty=-0.1, rotation=0.5, scale=1.5))
    _check(ctx, "twirl", space, {"centre": [0.3, -0.2], "angle": -5.0, "radius": 0.4})
    for segments in (1, 3, 7):
        _check(ctx, "mirror", space, {"centre": [0.3, -0.2], "angle": 0.7, "segments": segments})
