import { describe, expect, it } from "vitest";
import { inkScale, spreadLabels } from "./live";

describe("stream labels", () => {
  it("leaves labels that already have room", () => {
    expect(spreadLabels([10, 40, 80], 12, 0, 100)).toEqual([10, 40, 80]);
  });

  it("pushes crowded labels apart, keeping their order and their middle", () => {
    const ys = spreadLabels([90, 91, 92], 12, 0, 200);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(12 - 1e-9);
    expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(12 - 1e-9);
    expect((ys[0] + ys[2]) / 2).toBeCloseTo(91);
  });

  it("stays inside its bounds", () => {
    const ys = spreadLabels([98, 99, 100], 12, 0, 100);
    expect(ys[2]).toBeLessThanOrEqual(100);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(12 - 1e-9);
  });

  it("keeps the input order when given unsorted positions", () => {
    const ys = spreadLabels([50, 10, 51], 12, 0, 100);
    expect(ys[1]).toBe(10);
    expect(Math.abs(ys[2] - ys[0])).toBeGreaterThanOrEqual(12 - 1e-9);
  });
});

describe("link density", () => {
  it("leaves sparse links alone", () => {
    expect(inkScale(100, 10000)).toBe(1);
  });

  it("thins dense links so the ink covers a fixed share of the area", () => {
    expect(inkScale(40000, 10000, 0.4)).toBeCloseTo(0.1);
  });

  it("never fades below a floor", () => {
    expect(inkScale(1e9, 1, 0.4, 0.06)).toBe(0.06);
  });
});
