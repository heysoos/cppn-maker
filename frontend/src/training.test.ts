import { describe, expect, it } from "vitest";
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
