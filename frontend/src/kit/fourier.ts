// Example Fourier features for the Network tab's picture. Classic: the engine projects the inputs
// with weights drawn at the feature scale and then multiplies by a frequency drawn at the same
// scale, so a wave's spatial frequency grows with scale². The other modes draw one set of waves,
// cos and sin of each, with the scale in cycles across the canvas (net/cppn.py). This draws
// look-alikes from the seed: the same kind of waves, not the network's own weights.

import type { FourierMode } from "../protocol";
export type { FourierMode };
export const SPAN = 4; // the coordinates' span at the default reach: the scale counts cycles across it

export type Wave = { kx: number; ky: number; phase: number; cos: boolean };

/** A small seeded generator (mulberry32), so the picture stays put while nothing changes. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(r: () => number) {
  return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

/** Up to `cap` of the `count` waves fed in at this scale, the same for the same seed. */
export function fourierWaves(
  count: number,
  scale: number,
  seed: number,
  cap: number,
  mode: FourierMode = "classic",
): Wave[] {
  const r = rng(seed * 2654435761 + 17);
  const n = Math.min(count, cap);
  if (mode === "classic")
    return Array.from({ length: n }, (_, i) => {
      const f = normal(r) * scale;
      return {
        kx: normal(r) * scale * f,
        ky: normal(r) * scale * f,
        phase: normal(r),
        cos: i % 2 === 0,
      };
    });
  const top = (2 * Math.PI * scale) / SPAN; // radians per unit at `scale` cycles across
  const pairs = Math.ceil(n / 2);
  const per = Math.max(1, Math.ceil(count / 4)); // grid: waves per axis, as the engine spreads them
  const ks = Array.from({ length: pairs }, (_, j): [number, number] => {
    if (mode === "gaussian") return [normal(r) * top, normal(r) * top];
    if (mode === "uniform")
      return [
        (r() * 2 - 1) * top * Math.sqrt(3),
        (r() * 2 - 1) * top * Math.sqrt(3),
      ];
    if (mode === "grid") {
      const k = Math.floor((j * per) / pairs);
      const size = ((2 * Math.PI) / SPAN) * scale ** (k / Math.max(1, per - 1));
      return j % 2 === 0 ? [size, 0] : [0, size];
    }
    const a = 2 * Math.PI * r();
    const size = ((2 * Math.PI) / SPAN) * scale ** r();
    return [Math.cos(a) * size, Math.sin(a) * size];
  });
  return Array.from({ length: n }, (_, i) => ({
    kx: ks[i >> 1][0],
    ky: ks[i >> 1][1],
    phase: 0,
    cos: i % 2 === 0,
  }));
}

/** The wave's value at a point, in -1..1. */
export function waveAt(w: Wave, x: number, y: number): number {
  const p = w.kx * x + w.ky * y + w.phase;
  return w.cos ? Math.cos(p) : Math.sin(p);
}
