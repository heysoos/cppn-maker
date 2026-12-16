// The box drawn around a layer in transform mode (Ctrl+T), and what a press on it takes hold of.
// The box frames what the layer shows: the canvas as the layer sees it, or, for an image, its
// pixels that are not transparent.
import type { Transform } from "./protocol";

/** Corners in document coordinates, clockwise from the top left as the layer sees it. */
export type Box = { corners: [number, number][]; centre: [number, number] };
/** Handles 0-3 are the corners, 4-7 the middles of the top, right, bottom and left edges. */
export type Grab = { kind: "move" } | { kind: "rotate" } | { kind: "scale"; handle: number };
/** x0, y0, x1, y1 in the layer's own frame, y down. */
export type Extent = [number, number, number, number];

/** The part of a contain-fitted image that is not transparent, in the layer's frame. `content` is
 * u0, v0, u1, v1 in 0..1 (v down), or null for the whole image. */
export function contentExtent(imgW: number, imgH: number, aspect: number, content: [number, number, number, number] | null): Extent {
  const imgAspect = imgW / imgH;
  const [hx, hy] = imgAspect >= aspect ? [aspect, aspect / imgAspect] : [imgAspect, 1];
  const [u0, v0, u1, v1] = content ?? [0, 0, 1, 1];
  return [-hx + u0 * 2 * hx, -hy + v0 * 2 * hy, -hx + u1 * 2 * hx, -hy + v1 * 2 * hy];
}

export function layerBox(t: Transform, aspect: number, extent?: Extent): Box {
  const [x0, y0, x1, y1] = extent ?? [-aspect, -1, aspect, 1];
  const [c, s] = [Math.cos(t.rotation) * t.scale, Math.sin(t.rotation) * t.scale];
  const place = (x: number, y: number): [number, number] => [t.tx + c * x - s * y, t.ty + s * x + c * y];
  return { corners: [place(x0, y0), place(x1, y0), place(x1, y1), place(x0, y1)], centre: place((x0 + x1) / 2, (y0 + y1) / 2) };
}

/** Where each handle sits: the four corners, then the middle of each edge. */
export function handles(box: Box): [number, number][] {
  const edges = box.corners.map(([ax, ay], i): [number, number] => {
    const [bx, by] = box.corners[(i + 1) % 4];
    return [(ax + bx) / 2, (ay + by) / 2];
  });
  return [...box.corners, ...edges];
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

/** A handle within `reach` scales, the inside moves, anywhere else turns the layer. */
export function grabAt(box: Box, x: number, y: number, reach: number): Grab {
  let best = -1;
  let nearest = reach;
  handles(box).forEach(([hx, hy], i) => {
    const d = Math.hypot(x - hx, y - hy);
    if (d <= nearest) [best, nearest] = [i, d];
  });
  if (best >= 0) return { kind: "scale", handle: best };
  return inside(box, x, y) ? { kind: "move" } : { kind: "rotate" };
}

/** The point that stays put while a handle is dragged: the opposite handle, or the centre. */
export function scalePivot(box: Box, handle: number, fromCentre: boolean): [number, number] {
  if (fromCentre) return box.centre;
  const opposite = handle < 4 ? (handle + 2) % 4 : 4 + ((handle - 4 + 2) % 4);
  return handles(box)[opposite];
}

const RESIZE = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];

/** The mouse cursor over a grab: resize arrows along the handle's direction, turn, or move. */
export function cursorFor(grab: Grab, box: Box): string {
  if (grab.kind === "move") return "move";
  if (grab.kind === "rotate") return "var(--cursor-rotate)";
  const [hx, hy] = handles(box)[grab.handle];
  const angle = Math.atan2(hy - box.centre[1], hx - box.centre[0]); // y is down, as on screen
  const step = Math.round(angle / (Math.PI / 4));
  return RESIZE[((step % 4) + 4) % 4];
}
