import { describe, expect, it } from "vitest";
import { surrogateFor } from "./surrogate";

describe("surrogate card curves", () => {
  it("threshold: a hard step at the level, a smooth one at least 0.05 wide", () => {
    const s = surrogateFor("threshold", { level: 0.5, softness: 0 })!;
    expect(s.hard!(0.49)).toBe(0);
    expect(s.hard!(0.5)).toBe(1);
    expect(s.soft!(0.5)).toBeCloseTo(0.5, 6);
    expect(s.soft!(0.45)).toBe(0);
    expect(s.soft!(0.55)).toBe(1);
    expect(s.soft!(0.475)).toBeGreaterThan(0);
  });
  it("threshold: a wider softness shows in both curves", () => {
    const s = surrogateFor("threshold", { level: 0.5, softness: 0.2 })!;
    expect(s.hard!(0.4)).toBeCloseTo(0.15625, 6); // what you see is already soft
    expect(s.soft!(0.4)).toBeCloseTo(0.15625, 6);
  });
  it("posterize: a staircase and its rounded twin, like the engine", () => {
    const s = surrogateFor("posterize", { levels: 4 })!;
    expect(s.hard!(0.1)).toBe(0);
    expect(s.hard!(0.2)).toBeCloseTo(1 / 3, 6);
    expect(s.hard!(1)).toBe(1);
    expect(s.soft!(0.5)).toBeCloseTo(0.5, 2); // half-way up the middle riser
    expect(s.soft!(0)).toBe(0);
    expect(s.soft!(1)).toBeCloseTo(1, 6);
  });
  it("has no plot for effects without a curve, and nothing for exact ones", () => {
    expect(surrogateFor("painterly", {})?.hard).toBeUndefined();
    expect(surrogateFor("blur", {})).toBeNull();
  });
});
