// Example Fourier features for the Network tab's picture. The engine projects the inputs with
// weights drawn at the feature scale and then multiplies by a frequency drawn at the same scale,
// so a wave's spatial frequency grows with scale². This draws look-alikes from the seed: the
// same kind of waves, not the network's own weights.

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
export function fourierWaves(count: number, scale: number, seed: number, cap: number): Wave[] {
  const r = rng(seed * 2654435761 + 17);
  return Array.from({ length: Math.min(count, cap) }, (_, i) => {
    const f = normal(r) * scale;
    return { kx: normal(r) * scale * f, ky: normal(r) * scale * f, phase: normal(r), cos: i % 2 === 0 };
  });
}

/** The wave's value at a point, in -1..1. */
export function waveAt(w: Wave, x: number, y: number): number {
  const p = w.kx * x + w.ky * y + w.phase;
  return w.cos ? Math.cos(p) : Math.sin(p);
}
