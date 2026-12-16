import { describe, expect, it } from "vitest";
import { chartWords, linePoints, span, type GoalChartData } from "./goalChart";

describe("goal chart words", () => {
  it("names what a histogram counts and its ends", () => {
    const words = chartWords({ type: "histogram", of: "brightness", target: [], layer: [] });
    expect(words).toMatchObject({ caption: "Brightness histogram", ends: ["black", "white"], target: "target" });
    expect(chartWords({ type: "histogram", of: "red", target: [], layer: [] }).caption).toBe("Red histogram");
    expect(chartWords({ type: "histogram", of: "opacity", target: [], layer: [] }).ends).toEqual(["clear", "solid"]);
  });

  it("calls a vignette's aim what is asked, from the middle to the corners", () => {
    const words = chartWords({ type: "profile", of: "opacity", target: [], layer: [], edge: 0.7 });
    expect(words).toMatchObject({ caption: "Opacity from the middle", ends: ["middle", "corner"], target: "asked" });
  });

  it("says what a bar of 0 means where the bars have no line to compare with", () => {
    expect(chartWords({ type: "style", target: [], layer: [], gaps: [0.1] }).note).toBe("0 = same as target");
    expect(chartWords({ type: "layers", names: [], values: [] }).note).toBe("since the anchor was set");
    expect(chartWords({ type: "spectrum", target: [], layer: [], band: [0, 1] }).note).toBeUndefined();
  });
});

describe("goal chart geometry", () => {
  it("spans both lines with a little room", () => {
    const [lo, hi] = span([[0, 2], [1, 4]]);
    expect(lo).toBeLessThan(0);
    expect(hi).toBeGreaterThan(4);
  });

  it("never divides by nothing", () => {
    const [lo, hi] = span([[1, 1]]);
    expect(hi).toBeGreaterThan(lo);
  });

  it("lays a line across the whole width, high values at the top", () => {
    const pts = linePoints([0, 1], 100, 40, 0, 1, 2);
    expect(pts[0]).toEqual([0, 38]);
    expect(pts[1]).toEqual([100, 2]);
  });
});

// the shape the engine sends, checked here so the protocol type stays honest
const sample: GoalChartData = { type: "spectrum", target: [1], layer: [1], band: [0.1, 0.9] };
void sample;
