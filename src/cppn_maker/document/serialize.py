"""JSON <-> Document, schema versioning and validation."""

from __future__ import annotations

import dataclasses
import json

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


def _validate_net(spec: NetworkSpec, z: list[float], fail) -> None:
    if not spec.widths or any(int(w) < 1 for w in spec.widths):
        fail("widths must be a non-empty list of positive sizes")
    if spec.activation not in ACTIVATIONS:
        fail(f"activation must be one of {ACTIVATIONS}, got {spec.activation!r}")
    if spec.output not in OUTPUTS:
        fail(f"output must be one of {OUTPUTS}, got {spec.output!r}")
    if spec.fourier and spec.activation == "sine":
        fail("fourier features cannot be combined with the sine activation")
    if spec.fourier and spec.fourier_dim < 1:
        fail("fourier_dim must be at least 1")
    if not (spec.use_x or spec.use_y or spec.use_r or spec.warps or spec.image_inputs):
        fail("no inputs are enabled; turn on x, y or r, or add a warp or image input")
    for warp in spec.warps:
        if warp.source not in WARP_SOURCES or warp.fn not in WARP_FNS:
            fail(f"warp must use a source in {WARP_SOURCES} and a fn in {WARP_FNS}, got {warp.source!r}/{warp.fn!r}")
    if spec.coord_scale <= 0:
        fail("coord_scale must be greater than 0")
    if spec.z_dim < 1:
        fail("z_dim must be at least 1")
    elif len(z) != spec.z_dim:
        fail(f"z has {len(z)} values but z_dim is {spec.z_dim}")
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
    if doc.canvas.dpi <= 0:
        raise DocumentError("canvas dpi must be greater than 0")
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
        if not 0.0 <= layer.opacity <= 1.0:
            fail("opacity must be between 0 and 1")
        if layer.blend not in BLEND_MODE_NAMES:
            fail(f"unknown blend mode {layer.blend!r}")
        if layer.transform.scale <= 0:
            fail("transform scale must be greater than 0")
        if layer.mask is not None:
            if layer.mask.transform.scale <= 0:
                fail("mask transform scale must be greater than 0")
            if layer.mask.channel not in MASK_CHANNELS:
                fail(f"mask channel must be one of {MASK_CHANNELS}, got {layer.mask.channel!r}")
        if isinstance(layer, CPPNLayer):
            _validate_net(layer.net, layer.z, fail)
