// Patches: the close-up squares a training step looks at, as the engine reports them
// (`/api/layers/{id}/patches`), and how the Train tab lays them out.

export type Patches = {
  /** How many patches, and their size in pixels along a side. */
  count: number;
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
