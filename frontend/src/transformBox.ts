// The box drawn around a layer in transform mode (Ctrl+T), and what a press on it takes hold of.
// A layer's frame is the canvas as the layer sees it: unmoved, the box is the canvas edge.
import type { Transform } from "./protocol";

/** Corners in document coordinates, clockwise from the top left as the layer sees it. */
export type Box = { corners: [number, number][]; centre: [number, number] };
export type Grab = { kind: "move" } | { kind: "rotate" } | { kind: "scale"; corner: number };

export function layerBox(t: Transform, aspect: number): Box {
  const [c, s] = [Math.cos(t.rotation) * t.scale, Math.sin(t.rotation) * t.scale];
  const place = (x: number, y: number): [number, number] => [t.tx + c * x - s * y, t.ty + s * x + c * y];
  return { corners: [place(-aspect, -1), place(aspect, -1), place(aspect, 1), place(-aspect, 1)], centre: [t.tx, t.ty] };
}

function inside(box: Box, x: number, y: number): boolean {
  // the same side of all four edges
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = box.corners[i];
    const [bx, by] = box.corners[(i + 1) % 4];
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cross !== 0) {
      if (sign && Math.sign(cross) !== sign) return false;
      sign = Math.sign(cross);
    }
  }
  return true;
}

/** A corner within `reach` scales, the inside moves, anywhere else turns the layer. */
export function grabAt(box: Box, x: number, y: number, reach: number): Grab {
  let best = -1;
  let nearest = reach;
  box.corners.forEach(([cx, cy], i) => {
    const d = Math.hypot(x - cx, y - cy);
    if (d <= nearest) [best, nearest] = [i, d];
  });
  if (best >= 0) return { kind: "scale", corner: best };
  return inside(box, x, y) ? { kind: "move" } : { kind: "rotate" };
}

/** The point that stays put while a corner is dragged: the opposite corner, or the centre. */
export function scalePivot(box: Box, corner: number, fromCentre: boolean): [number, number] {
  return fromCentre ? box.centre : box.corners[(corner + 2) % 4];
}
