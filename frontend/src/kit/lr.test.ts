import { describe, expect, it } from "vitest";
import { lrPlan } from "./lr";

describe("learning-rate schedule picture", () => {
  it("steps down by the decay every so many steps and runs a little past the stop", () => {
    const p = lrPlan({ lr: 0.01, decay: 0.5, every: 100, maxSteps: 300 });
    expect(p.steps.map((s) => s.at)).toEqual([0, 100, 200, 300]);
    expect(p.steps[2].lr).toBeCloseTo(0.0025);
    expect(p.stop).toBe(300);
    expect(p.span).toBeGreaterThan(300);
  });

  it("is flat without decay and has no stop when it trains until stopped", () => {
    const p = lrPlan({ lr: 0.003, decay: 1, every: 500, maxSteps: 0 });
    expect(new Set(p.steps.map((s) => s.lr)).size).toBe(1);
    expect(p.stop).toBeNull();
  });

  it("labels the powers of ten the rates pass through", () => {
    const p = lrPlan({ lr: 0.01, decay: 0.1, every: 100, maxSteps: 400 });
    expect(p.decades).toEqual([-2, -3, -4, -5, -6]);
  });
});
