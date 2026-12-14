import { describe, expect, it } from "vitest";
import { fadeAt, fadeSpan } from "./fadeMath";

// The same numbers as the engine's feathered_alpha tests (tests/test_training.py):
// distances are fractions of the picture's height, measured out from the target's outline.
describe("fadeAt", () => {
  const h = 81;
  it("is solid inside, half way through the feather in the middle, and gone past it", () => {
    expect(fadeAt(-0.1, 10 / h, 0)).toBe(1);
    expect(fadeAt(0.5 / h, 10 / h, 0)).toBeGreaterThan(0.95);
    expect(fadeAt(5 / h, 10 / h, 0)).toBeCloseTo(0.5, 5);
    expect(fadeAt(11.5 / h, 10 / h, 0)).toBe(0);
  });
  it("starts at the edge, out or in", () => {
    expect(fadeAt(4.5 / h, 10 / h, 6 / h)).toBe(1);
    expect(fadeAt(-1 / h, 10 / h, -6 / h)).toBeLessThan(1);
  });
  it("is a hard step with no feather", () => {
    expect(fadeAt(2.9 / h, 0, 3 / h)).toBe(1);
    expect(fadeAt(3.1 / h, 0, 3 / h)).toBe(0);
  });
});

describe("fadeSpan", () => {
  it("covers the outline, the whole fade and a margin either side", () => {
    const [lo, hi] = fadeSpan(0.1, 0.05);
    expect(lo).toBeLessThan(0);
    expect(hi).toBeGreaterThan(0.15);
    const [lo2] = fadeSpan(0.1, -0.15);
    expect(lo2).toBeLessThan(-0.15);
  });
});
