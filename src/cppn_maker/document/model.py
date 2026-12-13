"""The document: plain dataclasses, no torch. Index 0 of ``Document.layers`` is the bottom layer."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field

BLEND_MODE_NAMES = (
    "normal",
    "multiply",
    "screen",
    "overlay",
    "soft_light",
    "hard_light",
    "add",
    "subtract",
    "difference",
    "darken",
    "lighten",
    "color_dodge",
    "color_burn",
    "hue",
    "saturation",
    "color",
    "luminosity",
)


def new_id() -> str:
    return uuid.uuid4().hex[:12]


@dataclass
class Canvas:
    width_px: int
    height_px: int
    dpi: float = 300.0
    background: str | None = None  # "#rrggbb", or None for transparent

    @property
    def aspect(self) -> float:
        return self.width_px / self.height_px


@dataclass
class Transform:
    """Places layer content in the document: doc = t + scale * R(rotation) * layer."""

    tx: float = 0.0
    ty: float = 0.0
    rotation: float = 0.0  # radians
    scale: float = 1.0


@dataclass
class ColorAdjust:
    exposure: float = 0.0  # stops
    contrast: float = 0.0  # -1..1
    saturation: float = 0.0  # -1..1
    hue: float = 0.0  # degrees
    invert: bool = False


@dataclass
class Mask:
    asset: str
    transform: Transform = field(default_factory=Transform)
    invert: bool = False
    linked: bool = False  # True: follows the layer's transform; False: fixed in document space
    channel: str = "alpha"  # "alpha" | "luma"


@dataclass
class WarpSpec:
    source: str  # "x" | "y" | "r"
    fn: str  # "abs" | "sin" | "cos"
    frequency: float = 1.0


@dataclass
class ImageInputSpec:
    asset: str
    gain: float = 1.0


@dataclass
class NetworkSpec:
    widths: list[int] = field(default_factory=lambda: [512, 128, 64, 32, 16, 16, 3])
    activation: str = "tanh"  # "tanh" | "sine"
    first_omega0: float = 30.0
    hidden_omega0: float = 30.0
    fourier: bool = False
    fourier_dim: int = 128
    fourier_scale: float = 3.0
    use_x: bool = True
    use_y: bool = True
    use_r: bool = True
    warps: list[WarpSpec] = field(default_factory=list)
    image_inputs: list[ImageInputSpec] = field(default_factory=list)
    coord_scale: float = 2.0
    z_dim: int = 16
    z_scale: float = 1.0
    output: str = "rgb"  # "rgb" | "mono" | "hsv" | "rgba"
    gradient: list[tuple[float, str]] = field(default_factory=lambda: [(0.0, "#000000"), (1.0, "#ffffff")])
    seed: int = 0


@dataclass(kw_only=True)
class CPPNLayer:
    id: str
    name: str
    net: NetworkSpec
    z: list[float]
    kind: str = "cppn"
    visible: bool = True
    opacity: float = 1.0
    blend: str = "normal"
    transform: Transform = field(default_factory=Transform)
    mask: Mask | None = None
    adjust: ColorAdjust = field(default_factory=ColorAdjust)


@dataclass(kw_only=True)
class ImageLayer:
    id: str
    name: str
    asset: str
    kind: str = "image"
    visible: bool = True
    opacity: float = 1.0
    blend: str = "normal"
    transform: Transform = field(default_factory=Transform)
    mask: Mask | None = None
    adjust: ColorAdjust = field(default_factory=ColorAdjust)


Layer = CPPNLayer | ImageLayer


@dataclass
class Document:
    canvas: Canvas
    layers: list[Layer] = field(default_factory=list)
