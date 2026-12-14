/** How opaque a layer is asked to be at `d` from the target's outline (positive outwards).
 * Distances, `feather` and `edge` are fractions of the canvas height. The engine's
 * feathered_alpha (train/losses.py) does the same over every pixel. */
export function fadeAt(d: number, feather: number, edge: number): number {
  const t = Math.min(1, Math.max(0, (d - edge) / Math.max(feather, 1e-6)));
  return 1 - t * t * (3 - 2 * t);
}

/** The stretch of distances worth drawing: the outline, the whole fade, and a margin either side. */
export function fadeSpan(feather: number, edge: number): [number, number] {
  const start = Math.min(0, edge);
  const end = Math.max(0, edge + feather);
  const margin = Math.max(0.03, (end - start) * 0.2);
  return [start - margin, end + margin];
}
