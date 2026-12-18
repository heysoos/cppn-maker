import { describe, expect, it } from "vitest";
import { factorOf, outColumn, rateAfterDrag, rateAfterWheel, rateLabel, rateOf, type Rate } from "./rates";

const r = (column: number, scale = 1, frozen = false, neuron: number | null = null, input: number | null = null): Rate => ({ column, neuron, input, scale, frozen });

describe("learning rates", () => {
  it("finds the entry for a column, a neuron or a weight, and no other", () => {
    const rates = [r(1, 2), r(1, 0.5, false, 3), r(2, 1, true, 0, 4)];
    expect(rateOf(rates, 1)?.scale).toBe(2);
    expect(rateOf(rates, 1, 3)?.scale).toBe(0.5);
    expect(rateOf(rates, 2, 0, 4)?.frozen).toBe(true);
    expect(rateOf(rates, 2)).toBeUndefined();
    expect(rateOf(rates, 1, 2)).toBeUndefined();
  });

  it("multiplies the column's, the neuron's and the weight's factors, frozen as zero", () => {
    const rates = [r(1, 2), r(1, 0.5, false, 3), r(1, 3, false, 3, 1)];
    expect(factorOf(rates, 1, 3, 1)).toBeCloseTo(3);
    expect(factorOf(rates, 1, 3, 0)).toBeCloseTo(1);
    expect(factorOf(rates, 1, 0, 0)).toBeCloseTo(2);
    expect(factorOf([r(1, 2, true)], 1, 0, 0)).toBe(0);
    expect(factorOf([], 1, 0, 0)).toBe(1);
  });

  it("steps by about ten percent a notch, up when the wheel turns up, within limits", () => {
    expect(rateAfterWheel(1, -1)).toBeCloseTo(1.1, 2);
    expect(rateAfterWheel(1, 1)).toBeCloseTo(1 / 1.1, 2);
    expect(rateAfterWheel(9.9, -5)).toBe(10);
    expect(rateAfterWheel(0.06, 10)).toBe(0.05);
  });

  it("snaps to one when a step passes close to it", () => {
    expect(rateAfterWheel(0.95, -1)).toBe(1);
  });

  it("labels an entry briefly", () => {
    expect(rateLabel(r(1, 1, true))).toBe("frozen");
    expect(rateLabel(r(1, 1.5))).toBe("×1.50");
    expect(rateLabel(r(1, 0.25))).toBe("×0.25");
  });

  it("labels every rate to the same two decimals", () => {
    expect(rateLabel(r(1, 0.751))).toBe("×0.75");
    expect(rateLabel(r(1, 1.21))).toBe("×1.21");
    expect(rateLabel(r(1, 10))).toBe("×10");
  });

  it("follows a vertical drag: up is faster, about ten percent per 20 px, within limits", () => {
    expect(rateAfterDrag(1, -40)).toBeCloseTo(1.21, 2);
    expect(rateAfterDrag(1, 40)).toBeCloseTo(1 / 1.21, 2);
    expect(rateAfterDrag(0.8, -100)).toBeGreaterThan(1); // a drag passes through 1
    expect(rateAfterDrag(1, -2)).toBe(1); // and rests on it near by
    expect(rateAfterDrag(1, -10000)).toBe(10);
    expect(rateAfterDrag(1, 10000)).toBe(0.05);
  });

  it("names the Out column: after the inputs and every hidden layer", () => {
    expect(outColumn({ widths: [8, 6, 3] })).toBe(4);
  });
});
