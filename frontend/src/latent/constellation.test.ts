import { describe, expect, it } from "vitest";
import { paintAcross, pointOf, spokeAt, valueAt } from "./constellation";

const G = { n: 4, radius: 100, min: -3, max: 3 };

describe("the latent constellation", () => {
  it("puts each value on its spoke, the first straight up, the minimum at the centre", () => {
    expect(pointOf(G, 0, 3)).toEqual([0, -100]);
    const [x, y] = pointOf(G, 1, 0); // a quarter turn clockwise, on the 0 ring
    expect(x).toBeCloseTo(50);
    expect(y).toBeCloseTo(0);
    const [cx, cy] = pointOf(G, 2, -3);
    expect(Math.hypot(cx, cy)).toBeCloseTo(0);
  });

  it("finds the nearest spoke and the value at a distance, clamped to the range", () => {
    expect(spokeAt(G, 3, -90)).toBe(0);
    expect(spokeAt(G, 80, 10)).toBe(1);
    expect(spokeAt(G, -70, -60)).toBe(3);
    expect(valueAt(G, 0, -50)).toBeCloseTo(0);
    expect(valueAt(G, 0, -500)).toBe(3);
  });

  it("sets every spoke a stroke crosses, the shorter way round", () => {
    const g8 = { ...G, n: 8 };
    const z = [0, 0, 0, 0, 0, 0, 0, 0];
    // from spoke 6 (left) to spoke 1 (up and right): crosses 7 and 0 on the way, not 2 to 5
    const out = paintAcross(g8, z, [-100, 0], [70.7, -70.7]);
    expect(out).not.toBe(z);
    expect(out[6]).toBe(0); // the move before set the spoke it started on
    expect(out[1]).toBeCloseTo(3, 1);
    expect(out[7]).not.toBe(0);
    expect(out[0]).not.toBe(0);
    expect(out.slice(2, 6)).toEqual([0, 0, 0, 0]);
  });

  it("with no stroke before, sets only the spoke under the pointer", () => {
    expect(paintAcross(G, [0, 0, 0, 0], null, [0, -75])).toEqual([1.5, 0, 0, 0]);
  });
});
