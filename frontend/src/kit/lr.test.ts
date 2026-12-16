import { describe, expect, it } from "vitest";
import { lrPlan, rateAt } from "./lr";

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

describe("warmup and cosine in the schedule picture", () => {
  const base = { lr: 0.01, decay: 1, every: 1000, maxSteps: 0 };

  it("an old schedule has no warmup and keeps its steps", () => {
    expect(rateAt(base, 0)).toBeCloseTo(0.01);
    expect(rateAt({ ...base, decay: 0.5, every: 10 }, 25)).toBeCloseTo(0.0025);
  });

  it("climbs over the warmup like the engine", () => {
    const s = { ...base, warmup: 10 };
    expect(rateAt(s, 0)).toBeCloseTo(0.001);
    expect(rateAt(s, 9)).toBeCloseTo(0.01);
    expect(rateAt(s, 40)).toBeCloseTo(0.01);
  });

  it("falls along a cosine to the end rate at the stop, after the warmup", () => {
    const s = { ...base, maxSteps: 110, warmup: 10, schedule: "cosine" as const, lrEnd: 0.1 };
    expect(rateAt(s, 10)).toBeCloseTo(0.01);
    expect(rateAt(s, 60)).toBeCloseTo(0.0055);
    expect(rateAt(s, 110)).toBeCloseTo(0.001);
    const p = lrPlan(s);
    expect(p.points[0].lr).toBeCloseTo(0.001);
    expect(Math.max(...p.points.map((q) => q.lr))).toBeCloseTo(0.01);
    expect(p.decades).toEqual([-2, -3]);
  });

  it("uses the stepped decay when cosine has no stop", () => {
    expect(rateAt({ ...base, decay: 0.5, every: 10, schedule: "cosine" }, 25)).toBeCloseTo(0.0025);
  });

  it("keeps its scale when the cosine ends at 0", () => {
    const p = lrPlan({ ...base, maxSteps: 100, schedule: "cosine", lrEnd: 0 });
    expect(Number.isFinite(p.lo)).toBe(true);
    expect(p.lo).toBeGreaterThanOrEqual(-5);
  });
});
