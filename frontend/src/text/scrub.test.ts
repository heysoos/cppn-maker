import { describe, expect, it } from "vitest";
import { scrubPos } from "../components/scrub";
import { SIZE_RANGE, SIZE_TRAVEL } from "./sizes";

// the Size meter is logarithmic: where a size sits along it, and back
const pos = (pt: number) => Math.log(pt / SIZE_RANGE[0]) / Math.log(SIZE_RANGE[1] / SIZE_RANGE[0]);
const size = (p: number) => SIZE_RANGE[0] * Math.pow(SIZE_RANGE[1] / SIZE_RANGE[0], p);

describe("size scrub", () => {
  it("changes 48 pt by a few points for a short drag, not by half", () => {
    const after = size(scrubPos(pos(48), 30, false, SIZE_TRAVEL));
    expect(after).toBeGreaterThan(50);
    expect(after).toBeLessThan(58);
  });
  it("is finer with Shift", () => {
    const after = size(scrubPos(pos(48), 30, true, SIZE_TRAVEL));
    expect(after - 48).toBeGreaterThan(0.2);
    expect(after - 48).toBeLessThan(1.5);
  });
  it("still reaches big type in a long drag", () => {
    expect(size(scrubPos(pos(48), 600, false, SIZE_TRAVEL))).toBeGreaterThan(400);
  });
});
