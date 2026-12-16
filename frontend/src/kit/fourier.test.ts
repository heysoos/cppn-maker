import { describe, expect, it } from "vitest";
import { fourierWaves, waveAt } from "./fourier";

describe("fourier waves picture", () => {
  it("shows as many waves as are fed in, up to the cap", () => {
    expect(fourierWaves(4, 1, 7, 8)).toHaveLength(4);
    expect(fourierWaves(256, 1, 7, 8)).toHaveLength(8);
  });

  it("is the same for the same seed and finer for a larger scale", () => {
    expect(fourierWaves(6, 2, 3, 6)).toEqual(fourierWaves(6, 2, 3, 6));
    const mean = (s: number) => {
      const w = fourierWaves(64, s, 3, 64);
      return w.reduce((a, b) => a + Math.hypot(b.kx, b.ky), 0) / w.length;
    };
    expect(mean(4)).toBeGreaterThan(mean(1) * 4);
  });

  it("gives values between -1 and 1", () => {
    const [w] = fourierWaves(1, 3, 1, 1);
    for (const x of [-1, 0, 0.3, 1]) expect(Math.abs(waveAt(w, x, -x))).toBeLessThanOrEqual(1);
  });
});

describe("fourier wave modes", () => {
  const SPAN = 4;
  it("pairs cos and sin on one wave in the new modes", () => {
    const w = fourierWaves(8, 3, 5, 8, "gaussian");
    expect(w[0].cos && !w[1].cos).toBe(true);
    expect([w[1].kx, w[1].ky]).toEqual([w[0].kx, w[0].ky]);
    expect(w[0].phase).toBe(0);
  });

  it("grows linearly with the scale, not squared", () => {
    const a = fourierWaves(16, 2, 5, 16, "gaussian");
    const b = fourierWaves(16, 4, 5, 16, "gaussian");
    b.forEach((w, i) => expect(w.kx).toBeCloseTo(2 * a[i].kx, 6));
  });

  it("runs grid waves along one axis, from one cycle across to the scale", () => {
    const w = fourierWaves(64, 8, 5, 64, "grid");
    const cycles = w.map((v) => (Math.hypot(v.kx, v.ky) * SPAN) / (2 * Math.PI));
    w.forEach((v) => expect(v.kx === 0 || v.ky === 0).toBe(true));
    expect(Math.min(...cycles)).toBeCloseTo(1, 5);
    expect(Math.max(...cycles)).toBeLessThanOrEqual(8 + 1e-9);
  });

  it("keeps octave radii between one cycle and the scale", () => {
    const w = fourierWaves(64, 16, 5, 64, "octaves");
    for (const v of w) {
      const c = (Math.hypot(v.kx, v.ky) * SPAN) / (2 * Math.PI);
      expect(c).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(c).toBeLessThanOrEqual(16 + 1e-9);
    }
  });
});
