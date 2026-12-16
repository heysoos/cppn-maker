// The marquee's selection and the Fill tool's command. A selection is a rectangle or an ellipse in
// document coordinates; the engine reads the same shape (paint/selection.py).

export type SelectionShape = "rect" | "ellipse";
export type Selection = { shape: SelectionShape; box: [number, number, number, number] };
export type FillMode = "colour" | "linear" | "radial";
/** A gradient from `from` to `to` in document coordinates, through colour stops at 0..1. */
export type Gradient = { kind: "linear" | "radial"; from: [number, number]; to: [number, number]; stops: [number, string][] };
export type FillSettings = { mode: FillMode; opacity: number };
export const DEFAULT_FILL: FillSettings = { mode: "colour", opacity: 1 };

const TINY = 0.004; // a drag shorter than this, in document units, is a click

/** The selection a marquee drag from `a` to `b` makes; Shift makes it square, Alt grows it from `a` as the centre. */
export function selectionFromDrag(a: [number, number], b: [number, number], shape: SelectionShape, square: boolean, fromCentre: boolean): Selection | null {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  if (Math.hypot(dx, dy) < TINY) return null;
  if (square) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * side;
    dy = Math.sign(dy || 1) * side;
  }
  const [x0, y0] = fromCentre ? [a[0] - dx, a[1] - dy] : a;
  const [x1, y1] = square ? [a[0] + dx, a[1] + dy] : b;
  return { shape, box: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)] };
}

/** The Fill tool's command: a click fills with `colour`; a drag lays a gradient from `colour` to `second`. */
export function fillCommand(id: string, on: "layer" | "mask", fill: FillSettings, colour: string, second: string, a: [number, number], b: [number, number], selection: Selection | null) {
  const base = { op: "fill" as const, id, on, opacity: fill.opacity, ...(selection ? { selection } : {}) };
  if (fill.mode === "colour" || Math.hypot(b[0] - a[0], b[1] - a[1]) < TINY) return { ...base, colour };
  const gradient: Gradient = { kind: fill.mode, from: a, to: b, stops: [[0, colour], [1, second]] };
  return { ...base, gradient };
}

/** Trace the selection's outline on a 2D context, in screen coordinates. */
export function tracePath(ctx: CanvasRenderingContext2D, selection: Selection, toScreen: (x: number, y: number) => [number, number]): void {
  const [x0, y0] = toScreen(selection.box[0], selection.box[1]);
  const [x1, y1] = toScreen(selection.box[2], selection.box[3]);
  if (selection.shape === "rect") ctx.rect(x0, y0, x1 - x0, y1 - y0);
  else ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2);
}
