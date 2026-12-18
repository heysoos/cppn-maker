import { describe, expect, it } from "vitest";
import { fillsGaps } from "./scheduler";

const r = (x0: number, x1: number) => ({ x0, y0: -1, x1, y1: 1, width: 100, height: 100 });

describe("the kept whole picture under a close-up", () => {
  it("fills what the close-up does not cover, until the new one arrives", () => {
    expect(fillsGaps({ key: "a", region: r(-0.5, 0.5) }, { key: "a", region: r(-1, 1) })).toBe(true);
  });

  it("is not used once the layer changed, or when there is none, or when the close-up holds it all", () => {
    expect(fillsGaps({ key: "b", region: r(-0.5, 0.5) }, { key: "a", region: r(-1, 1) })).toBe(false);
    expect(fillsGaps({ key: "a", region: r(-0.5, 0.5) }, undefined)).toBe(false);
    expect(fillsGaps({ key: "a", region: r(-1, 1) }, { key: "a", region: r(-1, 1) })).toBe(false);
  });
});
