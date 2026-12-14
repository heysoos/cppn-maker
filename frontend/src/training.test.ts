import { describe, expect, it } from "vitest";
import { DEFAULT_TRAIN } from "./protocol";
import { TRAIN } from "./settings/train";
import { liveRun, trainingMark } from "./training";

describe("which layer shows that it is training", () => {
  it("is the layer the run belongs to, while the run is going or paused", () => {
    expect(trainingMark({ layer: "a", status: "running" }, "a")).toBe("running");
    expect(trainingMark({ layer: "a", status: "paused" }, "a")).toBe("paused");
    expect(trainingMark({ layer: "a", status: "running" }, "b")).toBeNull();
  });

  it("is no layer once the run has stopped or there is none", () => {
    expect(trainingMark({ layer: "a", status: "stopped" }, "a")).toBeNull();
    expect(trainingMark({ layer: "a", status: "idle" }, "a")).toBeNull();
    expect(trainingMark(null, "a")).toBeNull();
  });
});

describe("whether there is training to stop", () => {
  it("is so while a run is going or paused", () => {
    expect(liveRun({ layer: "a", status: "running" })).toBe(true);
    expect(liveRun({ layer: "a", status: "paused" })).toBe(true);
    expect(liveRun({ layer: "a", status: "stopped" })).toBe(false);
    expect(liveRun(null)).toBe(false);
  });
});

describe("the sampling settings", () => {
  it("start as the engine does, and keep the old behaviour by default", () => {
    expect(DEFAULT_TRAIN.sampling).toBe("grid");
    expect(TRAIN.sampling.options.map((o) => o.value)).toEqual(["grid", "area", "scatter"]);
    expect(TRAIN.emphasis.default).toBe(DEFAULT_TRAIN.emphasis);
    expect(TRAIN.points.default).toBe(DEFAULT_TRAIN.points);
    expect(TRAIN.points.options[0]).toMatchObject({ value: 0, label: "Grid" });
    for (const key of ["sampling", "emphasis", "points"] as const) expect(TRAIN[key].help.length).toBeGreaterThan(40);
  });
});
