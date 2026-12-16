// Point curves for colour adjustments, the same maths as the engine's composite/adjust.py: cubic
// Bezier segments between points [x, y, l, r, ml, mr], sampled into a lookup table that the
// shader reads with linear interpolation. Levels come first and are folded into the same table.
// tests/fixtures/curves.json holds both sides to it.
import type { ChannelCurve, ColorAdjust, CurvePoint, Levels } from "../protocol";

export const CURVE_LUT_SIZE = 257;
const T = 1 / 3;
export const DEFAULT_POINTS: CurvePoint[] = [
  [0, 0, T, T, 1, 1],
  [1, 1, T, T, 1, 1],
];

const bezier = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
};

/** One segment's Bezier control points, x then y: [x0, y0, x1, y1, x2, y2, x3, y3]. */
export function segment(a: CurvePoint, b: CurvePoint): number[] {
  const h = b[0] - a[0];
  return [a[0], a[1], a[0] + a[3] * h, a[1] + a[5] * a[3] * h, b[0] - b[2] * h, b[1] - b[4] * b[2] * h, b[0], b[1]];
}

/** The curve's output at v (unclamped), by finding the t where the segment's x reaches v. */
export function curveAt(points: CurvePoint[], v: number): number {
  const n = points.length;
  if (v <= points[0][0]) return points[0][1];
  if (v >= points[n - 1][0]) return points[n - 1][1];
  let i = 0;
  while (v > points[i + 1][0]) i++;
  const [x0, y0, x1, y1, x2, y2, x3, y3] = segment(points[i], points[i + 1]);
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 40; k++) {
    const t = (lo + hi) / 2;
    if (bezier(x0, x1, x2, x3, t) < v) lo = t;
    else hi = t;
  }
  return bezier(y0, y1, y2, y3, (lo + hi) / 2);
}

/** Levels then the curve, sampled at `size` evenly spaced inputs over [0, 1], clamped to [0, 1]. */
export function curveLut(points: CurvePoint[] | undefined, size = CURVE_LUT_SIZE, levels?: Levels): Float32Array {
  const pts = points?.length ? points : DEFAULT_POINTS;
  const out = new Float32Array(size);
  for (let k = 0; k < size; k++) {
    const v = k / (size - 1);
    out[k] = Math.min(1, Math.max(0, curveAt(pts, levels ? levelsAt(v, levels) : v)));
  }
  return out;
}

// ------------------------------------------------------------------ levels

export const IDENTITY_LEVELS: Levels = [0, 1, 1, 0, 1];

/** One input through levels: its input range stretched to 0..1, bent by the grey, laid on its output range. */
export function levelsAt(v: number, [ib, grey, iw, ob, ow]: Levels): number {
  const t = Math.min(1, Math.max(0, (v - ib) / (iw - ib)));
  return ob + (ow - ob) * t ** (1 / grey);
}

/** The input that levels take to x, for x inside the output range. */
export function levelsInverse(x: number, [ib, grey, iw, ob, ow]: Levels): number {
  const t = ow === ob ? 0 : Math.min(1, Math.max(0, (x - ob) / (ow - ob)));
  return ib + (iw - ib) * t ** grey;
}

/** Where the grey triangle sits: the input that comes out mid way between the output black and white. */
export const greyAt = ([ib, grey, iw]: Levels) => ib + (iw - ib) * 0.5 ** grey;

/** The grey (gamma) that puts the grey triangle at input g, kept to 0.1..10. */
export function gammaFromGrey(g: number, [ib, , iw]: Levels): number {
  const t = Math.min(0.999, Math.max(0.001, (g - ib) / (iw - ib)));
  return Math.min(10, Math.max(0.1, Math.log(t) / Math.log(0.5)));
}

/** Whether a channel's lookup table is used: it has levels or points. */
export const curveOn = (c: ChannelCurve | undefined) => !!c && (!!c.levels || (c.points?.length ?? 0) > 0);

/** Exposure (stops) then contrast about mid grey. */
export const tone = (v: number, exposure: number, contrast: number) => (v * 2 ** exposure - 0.5) * (1 + contrast) + 0.5;

/** Whether a channel's curve changes anything. */
export const curveActive = (c: ChannelCurve | undefined) => !!c && (!!c.exposure || !!c.contrast || curveOn(c));

export function adjustActive(a: ColorAdjust): boolean {
  return a.invert || a.exposure !== 0 || a.contrast !== 0 || a.saturation !== 0 || a.hue !== 0 || Object.values(a.curves ?? {}).some(curveActive);
}

/** A channel's whole curve as one function, for drawing: its tone, its levels, then its points. */
export function channelFn(a: ColorAdjust, channel: keyof ColorAdjust["curves"]): (v: number) => number {
  const c = a.curves?.[channel];
  const e = channel === "all" ? a.exposure : (c?.exposure ?? 0);
  const k = channel === "all" ? a.contrast : (c?.contrast ?? 0);
  const pts = c?.points;
  const lv = c?.levels;
  return (v) => {
    let t = tone(v, e, k);
    if (!lv && !pts?.length) return t;
    t = Math.min(1, Math.max(0, t));
    if (lv) t = levelsAt(t, lv);
    return pts?.length ? Math.min(1, Math.max(0, curveAt(pts, t))) : t;
  };
}

// ------------------------------------------------------------------ editing points

const MIN_GAP = 0.01;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The input v that tone() takes to x: where to draw a point that lives after the tone. */
export const toneInverse = (x: number, exposure: number, contrast: number) => ((x - 0.5) / Math.max(0.05, 1 + contrast) + 0.5) / 2 ** exposure;

/** A new point at (x, y), its slope running from its left neighbour to its right one. */
export function addPoint(points: CurvePoint[], x: number, y: number): { points: CurvePoint[]; index: number } {
  let index = points.findIndex((p) => p[0] > x);
  if (index <= 0) index = index === 0 ? 1 : points.length - 1;
  const a = points[index - 1];
  const b = points[index];
  const px = Math.min(b[0] - MIN_GAP, Math.max(a[0] + MIN_GAP, x));
  const m = (b[1] - a[1]) / (b[0] - a[0]);
  const out = [...points];
  out.splice(index, 0, [px, clamp01(y), T, T, m, m]);
  return { points: out, index };
}

/** Point i moved to (x, y), kept between its neighbours and inside the box. */
export function movePoint(points: CurvePoint[], i: number, x: number, y: number): CurvePoint[] {
  const lo = i > 0 ? points[i - 1][0] + MIN_GAP : 0;
  const hi = i < points.length - 1 ? points[i + 1][0] - MIN_GAP : 1;
  return points.map((p, j) => (j === i ? [Math.min(hi, Math.max(lo, x)), clamp01(y), p[2], p[3], p[4], p[5]] : p));
}

/** Without point i; null when that would leave fewer than two. */
export function removePoint(points: CurvePoint[], i: number): CurvePoint[] | null {
  return points.length <= 2 ? null : points.filter((_, j) => j !== i);
}

/** Point i's handle on one side dragged to (hx, hy): its direction is the slope, its length a
 * share of the gap to that neighbour. Unless broken, the other side takes the same slope. */
export function setHandle(points: CurvePoint[], i: number, side: "l" | "r", hx: number, hy: number, broken: boolean): CurvePoint[] {
  const p = points[i];
  const nb = points[side === "l" ? i - 1 : i + 1];
  if (!nb) return points;
  const dx = side === "l" ? p[0] - hx : hx - p[0];
  const gap = Math.abs(nb[0] - p[0]);
  const length = Math.min(1, Math.max(0, dx / gap));
  const slope = dx > 1e-4 ? (side === "l" ? p[1] - hy : hy - p[1]) / dx : side === "l" ? p[4] : p[5];
  const q: CurvePoint = [...p];
  if (side === "l") q[2] = length;
  else q[3] = length;
  if (side === "l" || !broken) q[4] = slope;
  if (side === "r" || !broken) q[5] = slope;
  return points.map((x, j) => (j === i ? q : x));
}

/** A sharp corner (no handles), or back to a smooth bend. */
export function toggleCorner(points: CurvePoint[], i: number): CurvePoint[] {
  const p = points[i];
  const corner = p[2] === 0 && p[3] === 0;
  return points.map((x, j) => (j === i ? [p[0], p[1], corner ? T : 0, corner ? T : 0, p[4], p[5]] : x));
}

// ------------------------------------------------------------------ histogram

/** How many pixels have each value of a channel (All: brightness), in `bins` bins, the tallest 1.
 * Fully transparent pixels count only for A. */
export function histogram(src: Uint8ClampedArray, channel: keyof ColorAdjust["curves"], bins = 64): Float32Array {
  const out = new Float32Array(bins);
  for (let i = 0; i < src.length; i += 4) {
    if (channel !== "a" && src[i + 3] === 0) continue;
    const v = channel === "all" ? 0.3 * src[i] + 0.59 * src[i + 1] + 0.11 * src[i + 2] : src[i + "rgba".indexOf(channel)];
    out[Math.min(bins - 1, Math.floor((v / 256) * bins))] += 1;
  }
  const most = Math.max(...out);
  if (most > 0) for (let k = 0; k < bins; k++) out[k] /= most;
  return out;
}

// ------------------------------------------------------------------ a small picture, adjusted

/** RGBA8 (straight alpha) adjusted as composite/adjust.py does, for previews beside the controls. */
export function adjustPixels(src: Uint8ClampedArray, a: ColorAdjust): Uint8ClampedArray<ArrayBuffer> {
  // invert, tone and curves act on each channel alone: one table per channel
  const all = channelFn(a, "all");
  const tables = (["r", "g", "b"] as const).map((ch) => {
    const own = channelFn({ ...a, exposure: 0, contrast: 0, curves: { all: undefined, [ch]: a.curves?.[ch] } }, ch);
    return Float32Array.from({ length: 256 }, (_, v) => own(all(a.invert ? 1 - v / 255 : v / 255)));
  });
  const alpha = a.curves?.a ? Float32Array.from({ length: 256 }, (_, v) => channelFn(a, "a")(v / 255)) : null;
  const m = hueRows(a.hue);
  const s = 1 + a.saturation;
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    let r = tables[0][src[i]];
    let g = tables[1][src[i + 1]];
    let b = tables[2][src[i + 2]];
    const grey = 0.3 * r + 0.59 * g + 0.11 * b;
    r = grey + (r - grey) * s;
    g = grey + (g - grey) * s;
    b = grey + (b - grey) * s;
    out[i] = Math.round(clamp01(m[0] * r + m[1] * g + m[2] * b) * 255);
    out[i + 1] = Math.round(clamp01(m[3] * r + m[4] * g + m[5] * b) * 255);
    out[i + 2] = Math.round(clamp01(m[6] * r + m[7] * g + m[8] * b) * 255);
    out[i + 3] = alpha ? Math.round(clamp01(alpha[src[i + 3]]) * 255) : src[i + 3];
  }
  return out;
}

/** The hue rotation of adjust.py, row by row. */
function hueRows(degrees: number): number[] {
  const t = (degrees * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const a = c + (1 - c) / 3;
  const b = (1 - c) / 3 - s / Math.sqrt(3);
  const d = (1 - c) / 3 + s / Math.sqrt(3);
  return [a, b, d, d, a, b, b, d, a];
}
