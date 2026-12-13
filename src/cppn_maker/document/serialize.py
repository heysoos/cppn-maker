"""JSON <-> Document, schema versioning and validation."""

from __future__ import annotations

import dataclasses
import json
import math

from ..color import parse_hex
from .model import (
    BLEND_MODE_NAMES,
    Canvas,
    ColorAdjust,
    CPPNLayer,
    Document,
    ImageInputSpec,
    ImageLayer,
    Layer,
    Mask,
    NetworkSpec,
    Transform,
    WarpSpec,
)

SCHEMA_VERSION = 1

ACTIVATIONS = ("tanh", "sine")
OUTPUTS = ("rgb", "mono", "hsv", "rgba")
WARP_SOURCES = ("x", "y", "r")
WARP_FNS = ("abs", "sin", "cos")
MASK_CHANNELS = ("alpha", "luma")


class DocumentError(ValueError):
    pass


class ProjectVersionError(DocumentError):
    pass


def doc_to_json(doc: Document) -> str:
    data = {"schema": SCHEMA_VERSION, **dataclasses.asdict(doc)}
    return json.dumps(data, indent=2)


def _mask(d: dict | None) -> Mask | None:
    if d is None:
        return None
    return Mask(**{**d, "transform": Transform(**d["transform"])})


def _net(d: dict) -> NetworkSpec:
    return NetworkSpec(
        **{
            **d,
            "warps": [WarpSpec(**w) for w in d["warps"]],
            "image_inputs": [ImageInputSpec(**i) for i in d["image_inputs"]],
            "gradient": [(float(pos), str(colour)) for pos, colour in d["gradient"]],
        }
    )


def _layer(d: dict) -> Layer:
    common = {
        **d,
        "transform": Transform(**d["transform"]),
        "mask": _mask(d["mask"]),
        "adjust": ColorAdjust(**d["adjust"]),
    }
    if d["kind"] == "cppn":
        return CPPNLayer(**{**common, "net": _net(d["net"])})
    if d["kind"] == "image":
        return ImageLayer(**common)
    raise DocumentError(f"unknown layer kind {d['kind']!r}")


def doc_from_json(text: str) -> Document:
    data = json.loads(text)
    schema = data.get("schema")
    if not isinstance(schema, int):
        raise DocumentError("document has no schema version")
    if schema > SCHEMA_VERSION:
        raise ProjectVersionError(
            f"document schema {schema} is newer than this version of CPPN Maker supports ({SCHEMA_VERSION})"
        )
    try:
        return Document(canvas=Canvas(**data["canvas"]), layers=[_layer(d) for d in data["layers"]])
    except (KeyError, TypeError) as e:
        raise DocumentError(f"malformed document: {e}") from e


def referenced_assets(doc: Document) -> set[str]:
    ids: set[str] = set()
    for layer in doc.layers:
        if layer.mask is not None:
            ids.add(layer.mask.asset)
        if isinstance(layer, ImageLayer):
            ids.add(layer.asset)
        else:
            ids.update(i.asset for i in layer.net.image_inputs)
    return ids


# Sizes beyond these exhaust memory long before they make a better picture.
MAX_WIDTH, MAX_DEPTH, MAX_Z_DIM = 4096, 32, 256


def _finite(*values) -> bool:
    return all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in values)


def _validate_transform(t: Transform, what: str, fail) -> None:
    if not _finite(t.scale) or t.scale <= 0:
        fail(f"{what} scale must be a number greater than 0")
    if not _finite(t.tx, t.ty, t.rotation):
        fail(f"{what} position and rotation must be finite numbers")


def _validate_net(spec: NetworkSpec, z: list[float], fail) -> None:
    if not spec.widths or any(not isinstance(w, int) or isinstance(w, bool) or w < 1 for w in spec.widths):
        fail("widths must be a non-empty list of positive whole numbers")
    if len(spec.widths) > MAX_DEPTH or max(spec.widths) > MAX_WIDTH:
        fail(f"a network can have at most {MAX_DEPTH} layers of at most {MAX_WIDTH} units")
    if isinstance(spec.z_dim, int) and spec.z_dim > MAX_Z_DIM:
        fail(f"the latent can have at most {MAX_Z_DIM} dimensions")
    if isinstance(spec.fourier_dim, int) and spec.fourier_dim > MAX_WIDTH:
        fail(f"fourier_dim can be at most {MAX_WIDTH}")
    if spec.activation not in ACTIVATIONS:
        fail(f"activation must be one of {ACTIVATIONS}, got {spec.activation!r}")
    if spec.output not in OUTPUTS:
        fail(f"output must be one of {OUTPUTS}, got {spec.output!r}")
    if spec.fourier and spec.activation == "sine":
        fail("fourier features cannot be combined with the sine activation")
    if spec.fourier and (not isinstance(spec.fourier_dim, int) or spec.fourier_dim < 1):
        fail("fourier_dim must be a whole number of at least 1")
    if spec.fourier and (not _finite(spec.fourier_scale) or spec.fourier_scale <= 0):
        fail("fourier_scale must be a number greater than 0")
    if spec.activation == "sine" and (
        not _finite(spec.first_omega0, spec.hidden_omega0) or spec.first_omega0 <= 0 or spec.hidden_omega0 <= 0
    ):
        fail("omega values must be numbers greater than 0")
    if any(not _finite(w.frequency) for w in spec.warps) or any(not _finite(i.gain) for i in spec.image_inputs):
        fail("warp frequencies and image input gains must be finite numbers")
    if not (spec.use_x or spec.use_y or spec.use_r or spec.warps or spec.image_inputs):
        fail("no inputs are enabled; turn on x, y or r, or add a warp or image input")
    for warp in spec.warps:
        if warp.source not in WARP_SOURCES or warp.fn not in WARP_FNS:
            fail(f"warp must use a source in {WARP_SOURCES} and a fn in {WARP_FNS}, got {warp.source!r}/{warp.fn!r}")
    if not _finite(spec.coord_scale) or spec.coord_scale <= 0:
        fail("coord_scale must be a number greater than 0")
    if not _finite(spec.z_scale):
        fail("z_scale must be a finite number")
    if not isinstance(spec.z_dim, int) or spec.z_dim < 1:
        fail("z_dim must be a whole number of at least 1")
    elif len(z) != spec.z_dim:
        fail(f"z has {len(z)} values but z_dim is {spec.z_dim}")
    elif not _finite(*z):
        fail("z values must be finite numbers")
    if len(spec.gradient) < 2:
        fail("gradient needs at least 2 stops")
    for _, colour in spec.gradient:
        try:
            parse_hex(colour)
        except ValueError as e:
            fail(f"gradient {e}")


def validate(doc: Document) -> None:
    """Raise DocumentError naming the layer and field of the first problem found."""
    if doc.canvas.width_px < 1 or doc.canvas.height_px < 1:
        raise DocumentError("canvas width and height must be at least 1 pixel")
    if not _finite(doc.canvas.dpi) or doc.canvas.dpi <= 0:
        raise DocumentError("canvas dpi must be a number greater than 0")
    if doc.canvas.background is not None:
        try:
            parse_hex(doc.canvas.background)
        except ValueError as e:
            raise DocumentError(f"canvas background {e}") from e

    seen: set[str] = set()
    for layer in doc.layers:

        def fail(message: str, layer=layer) -> None:
            raise DocumentError(f"layer {layer.name!r}: {message}")

        if layer.id in seen:
            fail(f"duplicate layer id {layer.id!r}")
        seen.add(layer.id)
        if not _finite(layer.opacity) or not 0.0 <= layer.opacity <= 1.0:
            fail("opacity must be between 0 and 1")
        if layer.blend not in BLEND_MODE_NAMES:
            fail(f"unknown blend mode {layer.blend!r}")
        _validate_transform(layer.transform, "transform", fail)
        a = layer.adjust
        if not _finite(a.exposure, a.contrast, a.saturation, a.hue):
            fail("colour adjustments must be finite numbers")
        if layer.mask is not None:
            _validate_transform(layer.mask.transform, "mask transform", fail)
            if layer.mask.channel not in MASK_CHANNELS:
                fail(f"mask channel must be one of {MASK_CHANNELS}, got {layer.mask.channel!r}")
        if isinstance(layer, CPPNLayer):
            _validate_net(layer.net, layer.z, fail)
