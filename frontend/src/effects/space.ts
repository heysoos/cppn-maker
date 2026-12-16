// An effect's settings turned into shader uniforms: the twin of the engine's effects/base.py `resolve`.
// Sizes become pixels, angles pixel-grid orientations, points (col, row) of the region's pixels.
import type { EffectParam, EffectSpec, Region, Transform } from "../protocol";

export type Uniforms = Record<string, number | number[]>;
type Value = number | string | boolean | number[];

function clampAmount(p: EffectParam, v: number): number {
  if (p.min !== null) v = Math.max(p.min, v);
  if (p.max !== null) v = Math.min(p.max, v);
  return v;
}

function hexToRgb(value: string): number[] {
  const v = value.replace(/^#/, "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
}

/** Fill defaults, clamp to ranges and convert by unit; uniforms are named `p_<name>`. */
export function resolveParams(
  spec: EffectSpec,
  params: Record<string, Value>,
  region: Region,
  transform: Transform,
): Uniforms {
  const dx = (region.x1 - region.x0) / region.width;
  const dy = (region.y1 - region.y0) / region.height;
  const c = Math.cos(transform.rotation);
  const s = Math.sin(transform.rotation);
  const out: Uniforms = {};
  for (const p of spec.params) {
    const v: Value = params[p.name] ?? p.default;
    let r: number | number[];
    if (p.kind === "amount") {
      r = clampAmount(p, Number(v));
      if (p.unit === "size") r = (r * 2 * transform.scale) / dx;
      else if (p.unit === "angle") r = r + transform.rotation;
    } else if (p.kind === "choice") {
      const i = p.choices.indexOf(v as string);
      r = i >= 0 ? i : Math.max(0, p.choices.indexOf(p.default as string));
    } else if (p.kind === "flag") {
      r = v ? 1 : 0;
    } else if (p.kind === "colour") {
      r = hexToRgb(v as string);
    } else {
      const [px, py] = v as number[];
      const x = transform.tx + transform.scale * (c * px - s * py);
      const y = transform.ty + transform.scale * (s * px + c * py);
      r = [(x - region.x0) / dx, (y - region.y0) / dy];
    }
    out[`p_${p.name}`] = r;
  }
  return out;
}
