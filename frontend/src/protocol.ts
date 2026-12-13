// Types shared with the engine, and the binary frame codec. See docs/superpowers/plans/2026-12-13-app.md.

export type Transform = { tx: number; ty: number; rotation: number; scale: number };
export type ColorAdjust = { exposure: number; contrast: number; saturation: number; hue: number; invert: boolean };
export type Mask = { asset: string; transform: Transform; invert: boolean; linked: boolean; channel: "alpha" | "luma" };
export type Warp = { source: "x" | "y" | "r"; fn: "abs" | "sin" | "cos"; frequency: number };
export type ImageInput = { asset: string; gain: number };
export type GradientStop = [number, string];

export type NetworkSpec = {
  widths: number[];
  activation: "tanh" | "sine";
  first_omega0: number;
  hidden_omega0: number;
  fourier: boolean;
  fourier_dim: number;
  fourier_scale: number;
  use_x: boolean;
  use_y: boolean;
  use_r: boolean;
  warps: Warp[];
  image_inputs: ImageInput[];
  coord_scale: number;
  z_dim: number;
  z_scale: number;
  output: "rgb" | "mono" | "hsv" | "rgba";
  gradient: GradientStop[];
  seed: number;
};

type LayerBase = {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blend: string;
  transform: Transform;
  mask: Mask | null;
  adjust: ColorAdjust;
};
export type CPPNLayer = LayerBase & { kind: "cppn"; net: NetworkSpec; z: number[] };
export type ImageLayer = LayerBase & { kind: "image"; asset: string };
export type Layer = CPPNLayer | ImageLayer;

export type Canvas = { width_px: number; height_px: number; dpi: number; background: string | null };
export type Doc = { canvas: Canvas; layers: Layer[] };
export type Region = { x0: number; y0: number; x1: number; y1: number; width: number; height: number };

/** [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f */
export type Affine = [number, number, number, number, number, number];

export type Command =
  | { op: "set_layer"; id: string; props: Partial<Omit<LayerBase, "id" | "mask" | "transform" | "adjust">> & { transform?: Partial<Transform>; adjust?: Partial<ColorAdjust> } }
  | { op: "set_net"; id: string; props: Partial<Omit<NetworkSpec, "seed">> }
  | { op: "reseed"; id: string; seed: number }
  | { op: "set_z"; id: string; z: number[] }
  | { op: "set_mask"; id: string; mask: (Partial<Mask> & { asset: string }) | null }
  | { op: "set_mask_props"; id: string; props: Partial<Omit<Mask, "transform">> & { transform?: Partial<Transform> } }
  | { op: "add_cppn"; seed?: number; preset?: string }
  | { op: "add_image"; asset: string }
  | { op: "remove_layer"; id: string }
  | { op: "duplicate_layer"; id: string }
  | { op: "move_layer"; id: string; index: number }
  | { op: "set_canvas"; props: Partial<Canvas> };

export type UndoInfo = { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null };
export type ProjectInfo = { path: string | null; name: string; dirty: boolean };

export type StateMessage = {
  type: "state";
  ack?: number;
  created?: string;
  doc: Doc;
  renderKeys: Record<string, string>;
  maskKeys: Record<string, string | null>;
  undo: UndoInfo;
  project: ProjectInfo;
  recovery?: { name: string; savedAt: string };
};

export type ServerMessage =
  | StateMessage
  | { type: "meta"; presets: Record<string, number[]>; blendModes: string[] }
  | { type: "error"; message: string; ack?: number }
  | { type: "picked"; purpose: string; req: number | null; path: string | null }
  | { type: "render_none"; layer: string; kind: "layer" | "mask" | "thumb"; req: number }
  | { type: "variations"; layer: string; mode: "seed" | "z"; req: number; items: { seed: number; z: number[] }[] }
  | { type: "export_progress"; stage: "image" | "layers"; done: number; total: number }
  | { type: "export_done"; path: string }
  | { type: "export_cancelled" };

export type FrameHeader = {
  kind: "layer" | "mask" | "thumb" | "variation";
  layer: string;
  req: number;
  key?: string;
  width: number;
  height: number;
  region?: Region;
  final: boolean;
  index?: number;
  toLocal?: Affine;
};

export type Frame = { header: FrameHeader; pixels: Uint8Array };

/** 4-byte little-endian header length, UTF-8 JSON header, then raw pixels. */
export function decodeFrame(data: ArrayBuffer): Frame {
  const n = new DataView(data).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n))) as FrameHeader;
  return { header, pixels: new Uint8Array(data, 4 + n) };
}

export function encodeFrame(header: object, pixels: Uint8Array): ArrayBuffer {
  const head = new TextEncoder().encode(JSON.stringify(header));
  const out = new Uint8Array(4 + head.length + pixels.length);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  out.set(pixels, 4 + head.length);
  return out.buffer;
}
