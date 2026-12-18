import { describe, expect, it } from "vitest";
import { panView, shownSteps, wheelZooms, zoomView, CHART_FULL, CHART_LEAST, pinnedHeight, lossAxis } from "./chartView";

describe("shownSteps", () => {
  it("shows the whole run without a view, and follows a growing run when the view reaches its end", () => {
    expect(shownSteps(null, 1, 500)).toEqual({ x0: 1, x1: 500, follow: true });
    expect(shownSteps({ span: 100, end: null }, 1, 500)).toEqual({ x0: 400, x1: 500, follow: true });
    expect(shownSteps({ span: 100, end: 300 }, 1, 500)).toEqual({ x0: 200, x1: 300, follow: false });
  });

  it("keeps the view inside the run", () => {
    expect(shownSteps({ span: 100, end: 50 }, 1, 500)).toEqual({ x0: 1, x1: 101, follow: false });
    expect(shownSteps({ span: 900, end: 300 }, 1, 500)).toEqual({ x0: 1, x1: 500, follow: true });
  });
});

describe("zoomView", () => {
  it("zooms in around the step under the pointer", () => {
    const v = zoomView(null, 1, 1001, 501, 0.5);
    expect(v).toEqual({ span: 500, end: 751 });
  });

  it("keeps following the run when zoomed at its end", () => {
    expect(zoomView(null, 1, 1001, 1001, 0.5)).toEqual({ span: 500, end: null });
  });

  it("goes no closer than a few steps, and zooming all the way out is the whole run", () => {
    expect(zoomView({ span: 12, end: 500 }, 1, 1001, 494, 0.1)!.span).toBe(10);
    expect(zoomView({ span: 800, end: 900 }, 1, 1001, 500, 2)).toBeNull();
  });
});

describe("panView", () => {
  it("moves the view by a number of steps and stops at the run's ends", () => {
    expect(panView({ span: 100, end: 300 }, 1, 1001, -50)).toEqual({ span: 100, end: 250 });
    expect(panView({ span: 100, end: 300 }, 1, 1001, -500)).toEqual({ span: 100, end: 101 });
    expect(panView({ span: 100, end: 300 }, 1, 1001, 5000)).toEqual({ span: 100, end: null });
    expect(panView(null, 1, 1001, -50)).toBeNull();
  });
});

describe("wheelZooms", () => {
  it("leaves a plain wheel to scroll the panel; Ctrl or Cmd with the wheel zooms", () => {
    expect(wheelZooms({ ctrlKey: false, metaKey: false })).toBe(false);
    expect(wheelZooms({ ctrlKey: true, metaKey: false })).toBe(true);
    expect(wheelZooms({ ctrlKey: false, metaKey: true })).toBe(true);
  });
});

describe("the loss chart as the Train tab scrolls", () => {
  it("shrinks by as much as the panel scrolled, down to its smallest, and grows back", () => {
    expect(pinnedHeight(0)).toBe(CHART_FULL);
    expect(pinnedHeight(40)).toBe(CHART_FULL - 40);
    expect(pinnedHeight(10_000)).toBe(CHART_LEAST);
    expect(pinnedHeight(-20)).toBe(CHART_FULL); // overscroll at the top
    expect(CHART_LEAST).toBeLessThan(CHART_FULL);
  });
});

describe("the loss chart's y axis as it shrinks", () => {
  it("keeps full-size text and every label when the chart is full", () => {
    const a = lossAxis(0, 2, CHART_FULL - 34);
    expect(a.font).toBe(11);
    expect(a.decades).toEqual([0, 1, 2]);
    expect(a.halves).toBe(true);
    expect(a.ticks).toBe(true);
  });

  it("never puts two labels closer than a line of text", () => {
    for (let h = CHART_LEAST; h <= CHART_FULL; h += 4) {
      for (const [l0, l1] of [[-6, 2], [-3, 0], [0, 1], [-12, 3]]) {
        const a = lossAxis(l0, l1, h - 34);
        const per = (h - 34) / (l1 - l0); // pixels per decade
        const ys = a.decades.map((e) => (e - l0) * per);
        if (a.halves) for (let e = l0; e < l1; e++) for (const m of [2, 5]) ys.push((e - l0 + Math.log10(m)) * per);
        ys.sort((p, q) => p - q);
        for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(a.font * 1.4); // a line of text, with its leading
        expect(a.decades.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("shrinks the text and the markers when the chart shrinks", () => {
    const a = lossAxis(-6, 2, CHART_LEAST - 34);
    expect(a.font).toBeLessThan(11);
    expect(a.font).toBeGreaterThanOrEqual(9);
    expect(a.dot).toBeLessThan(lossAxis(-6, 2, CHART_FULL - 34).dot);
  });
});
