// The latent as a constellation: one spoke per value round a circle, the first straight up, the
// rest clockwise; a value's distance from the centre runs from min (the centre) to max (the rim).

export type Geometry = { n: number; radius: number; min: number; max: number };

const angle = (g: Geometry, i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / g.n;

export function pointOf(g: Geometry, i: number, value: number): [number, number] {
  const r = ((value - g.min) / (g.max - g.min)) * g.radius;
  const x = r * Math.cos(angle(g, i));
  const y = r * Math.sin(angle(g, i));
  return [Math.abs(x) < 1e-9 ? 0 : x, Math.abs(y) < 1e-9 ? 0 : y];
}

/** The spoke nearest the direction of (x, y) from the centre. */
export function spokeAt(g: Geometry, x: number, y: number): number {
  const a = (Math.atan2(y, x) + Math.PI / 2 + 4 * Math.PI) % (2 * Math.PI);
  return Math.round(a / ((2 * Math.PI) / g.n)) % g.n;
}

/** The value at (x, y)'s distance from the centre, clamped to the range. */
export function valueAt(g: Geometry, x: number, y: number): number {
  const v = g.min + (Math.hypot(x, y) / g.radius) * (g.max - g.min);
  return Math.max(g.min, Math.min(g.max, v));
}

/** `values` with the spoke under `to` set, and every spoke between `from`'s and `to`'s, the
 * shorter way round, set from the straight stroke between them. A new array. */
export function paintAcross(g: Geometry, values: readonly number[], from: [number, number] | null, to: [number, number]): number[] {
  const out = values.slice();
  const end = spokeAt(g, ...to);
  if (from) {
    const start = spokeAt(g, ...from);
    const d = ((end - start + g.n + Math.floor(g.n / 2)) % g.n) - Math.floor(g.n / 2);
    for (let k = 1; k < Math.abs(d); k++) {
      const i = (start + Math.sign(d) * k + g.n) % g.n;
      // where the stroke crosses spoke i: the point on the segment in that direction
      const ux = Math.cos(angle(g, i));
      const uy = Math.sin(angle(g, i));
      const [ax, ay] = from;
      const [bx, by] = to;
      const den = (bx - ax) * uy - (by - ay) * ux;
      const t = Math.abs(den) < 1e-9 ? k / Math.abs(d) : Math.max(0, Math.min(1, (ay * ux - ax * uy) / den));
      out[i] = valueAt(g, ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  out[end] = valueAt(g, ...to);
  return out;
}
