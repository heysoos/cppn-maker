// Patches: the close-up squares a training step looks at, as the engine reports them
// (`/api/layers/{id}/patches`), and how the Train tab lays them out.

export type Patches = {
  /** How many patches, and their size in pixels along a side. */
  count: number;
  /** How many of them were drawn by hand: they come first. */
  drawn: number;
  size: number;
  /** 1: the targets only (an example, before a run). 2: what the layer made of each, underneath. */
  rows: number;
  /** The training step that looked at them, or null for an example. */
  step: number | null;
  /** How many times closer than the even grid the largest and the smallest of them look. */
  zoom: [number, number] | null;
  /** Each patch as fractions of the canvas from its top-left: x0, y0, x1, y1. */
  boxes: [number, number, number, number][];
  /** All the patches side by side, a row for the targets and one for what the layer made. */
  sheet: string | null;
};

/** CSS that shows patch `i` of row `row` out of a sheet of `count` x `rows` patches. */
export function spriteAt(i: number, row: number, count: number, rows: number): { backgroundSize: string; backgroundPosition: string } {
  const at = (k: number, n: number) => (n > 1 ? (k / (n - 1)) * 100 : 0);
  return { backgroundSize: `${count * 100}% ${rows * 100}%`, backgroundPosition: `${at(i, count)}% ${at(row, rows)}%` };
}

/** Columns for `count` patches in a panel `width` pixels wide: each at least 40 pixels across. */
export function cellsAcross(count: number, width: number): number {
  return Math.max(1, Math.min(count, Math.floor(width / 40)));
}

export function patchCaption(p: Patches): string {
  if (!p.count || !p.sheet) return "Add an image goal to cut patches from: they are placed where its target has detail.";
  const [far, near] = p.zoom ?? [1, 1];
  const closer = near.toFixed(1) === far.toFixed(1) ? `${near.toFixed(1)}×` : `${far.toFixed(1)}× to ${near.toFixed(1)}×`;
  const what = `${p.count} ${p.count === 1 ? "patch" : "patches"}, each ${p.size} px across and ${closer} closer than the grid`;
  if (p.step === null) return `${what}: an example of what a step looks at.`;
  return `${what}, as step ${p.step.toLocaleString("en-US")} saw them. Top: the target. Bottom: what the layer made there.`;
}

/** A point on the picture as fractions from its top-left. */
export type Frac = [number, number];

const MOST_POINTS = 200; // a drawn shape keeps at most this many points (the engine takes 512)
const SMALLEST = 0.005; // a shape narrower or shorter than this share of the picture is a slip

/** The pointer's trail over the picture (fractions from its top-left) as a drawn patch in document
 * coordinates (x across -aspect..aspect, y down -1..1): at most MOST_POINTS points, rounded,
 * inside the picture. Null when the trail is too small to be a shape. */
export function shapeFrom(trail: Frac[], aspect: number): number[][] | null {
  if (trail.length < 3) return null;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const pts = trail.map(([x, y]) => [clamp(x), clamp(y)]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  if (Math.max(...xs) - Math.min(...xs) < SMALLEST || Math.max(...ys) - Math.min(...ys) < SMALLEST) return null;
  const every = Math.ceil(pts.length / MOST_POINTS);
  const kept = pts.filter((_, i) => i % every === 0);
  if (every > 1 && kept.length < MOST_POINTS) kept.push(pts[pts.length - 1]);
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  return kept.map(([x, y]) => [round((x * 2 - 1) * aspect), round(y * 2 - 1)]);
}

/** A drawn patch's document points as fractions of the picture from its top-left. */
export function fromDoc(shape: number[][], aspect: number): Frac[] {
  return shape.map(([x, y]) => [(x / aspect + 1) / 2, (y + 1) / 2]);
}
