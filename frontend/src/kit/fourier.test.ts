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
