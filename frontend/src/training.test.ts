import { describe, expect, it } from "vitest";
import { DEFAULT_TRAIN } from "./protocol";
import { TRAIN } from "./settings/train";
import { liveRun, MAX_POINTS, maxPoints, pointBytes, shownPoints, storedPoints, trainingMark } from "./training";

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
    expect(DEFAULT_TRAIN.points).toBe(0);
    expect(TRAIN.sampling.options.map((o) => o.value)).toEqual(["grid", "area", "scatter", "patches"]);
    expect(TRAIN.emphasis.default).toBe(DEFAULT_TRAIN.emphasis);
    for (const key of ["sampling", "emphasis", "scatter_points"] as const) expect(TRAIN[key].help.length).toBeGreaterThan(40);
  });

  it("points per step is a slider on a log scale", () => {
    expect(TRAIN.scatter_points).toMatchObject({ kind: "amount", log: true, digits: 0 });
    expect(TRAIN.scatter_points.min).toBeLessThanOrEqual(1000);
  });
});

describe("points per step", () => {
  const GB = 2 ** 30;
  const small = { widths: [128, 128, 128, 128], fourier: false, fourier_dim: 128 };
  const usual = { widths: [512, 128, 64, 32, 16, 16, 3], fourier: false, fourier_dim: 128 };

  it("follows the even grid until it is set to something else", () => {
    expect(shownPoints(0, 43776)).toBe(43776);
    expect(shownPoints(120000, 43776)).toBe(120000);
    expect(storedPoints(43776, 43776)).toBe(0); // at the grid's count it keeps following the grid
    expect(storedPoints(119999.6, 43776)).toBe(120000);
  });

  it("takes about as much memory a point as was measured", () => {
    // measured on the engine: 3100 to 3200 bytes for four layers of 128, 4800 to 5500 for the usual shape,
    // 6700 with Fourier features on. The estimate errs on the high side, never under.
    expect(pointBytes(small)).toBeGreaterThanOrEqual(3200);
    expect(pointBytes(small)).toBeLessThan(3200 * 1.6);
    expect(pointBytes(usual)).toBeGreaterThanOrEqual(5500);
    expect(pointBytes({ ...small, fourier: true })).toBeGreaterThanOrEqual(6760);
  });

  it("tops out at what fits in half the video memory", () => {
    const top = maxPoints(usual, 8 * GB);
    expect(top * pointBytes(usual)).toBeLessThanOrEqual(4 * GB);
    expect(top).toBeGreaterThan(400_000);
    expect(maxPoints(usual, 16 * GB)).toBeGreaterThan(top);
    expect(maxPoints({ ...usual, widths: [512, 512, 512, 512, 512, 512] }, 8 * GB)).toBeLessThan(top);
  });

  it("stays within what the engine accepts, with or without a graphics card", () => {
    expect(maxPoints(small, 1024 * GB)).toBe(MAX_POINTS);
    expect(maxPoints(usual, 0)).toBe(262144); // no graphics card: a fixed, modest top
    expect(maxPoints({ ...usual, widths: Array(12).fill(2048) }, 2 * GB)).toBe(65536); // never so low the slider has no room
  });
});
