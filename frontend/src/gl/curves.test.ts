// The curve maths must match the engine's (composite/adjust.py): both build the same lookup table,
// checked here against the file the engine's tests use too.
import { describe, expect, it } from "vitest";
import fixture from "../../../tests/fixtures/curves.json";
import type { CurvePoint } from "../protocol";
import { addPoint, adjustActive, adjustPixels, curveLut, CURVE_LUT_SIZE, DEFAULT_POINTS, movePoint, removePoint, setHandle, toggleCorner, tone, toneInverse } from "./curves";

describe("curves", () => {
  it("use the engine's table size", () => expect(CURVE_LUT_SIZE).toBe(fixture.size));

  it.each(fixture.cases.map((c) => [c.name, c] as const))("%s matches the engine", (_name, c) => {
    const lut = curveLut(c.points as CurvePoint[]);
    for (const [index, value] of c.expect) expect(lut[index]).toBeCloseTo(value, 4);
  });

  it("the default points are a straight line", () => {
    const lut = curveLut(DEFAULT_POINTS);
    expect(lut[64]).toBeCloseTo(0.25, 4);
    expect(lut[200]).toBeCloseTo(200 / 256, 4);
  });

  it("tone is exposure then contrast about mid grey", () => {
    expect(tone(0.25, 1, 0)).toBeCloseTo(0.5);
    expect(tone(0.75, 0, 1)).toBeCloseTo(1);
  });

  it("an adjustment is active when anything differs from the default", () => {
    const base = { exposure: 0, contrast: 0, saturation: 0, hue: 0, invert: false, curves: {} };
    expect(adjustActive(base)).toBe(false);
    expect(adjustActive({ ...base, curves: { r: {} } })).toBe(false);
    expect(adjustActive({ ...base, curves: { r: { exposure: 0.5 } } })).toBe(true);
    expect(adjustActive({ ...base, curves: { a: { points: DEFAULT_POINTS } } })).toBe(true);
    expect(adjustActive({ ...base, hue: 3 })).toBe(true);
  });
});

describe("editing curve points", () => {
  const P = DEFAULT_POINTS;

  it("adds a point in order, with its slope from its neighbours", () => {
    const { points, index } = addPoint(P, 0.5, 0.8);
    expect(index).toBe(1);
    expect(points.map((p) => p[0])).toEqual([0, 0.5, 1]);
    expect(points[1][1]).toBe(0.8);
    expect(points[1][4]).toBeCloseTo(1);
  });

  it("moves a point only between its neighbours, and keeps it in the box", () => {
    const { points } = addPoint(P, 0.5, 0.5);
    const moved = movePoint(points, 1, 1.4, 1.3);
    expect(moved[1][0]).toBeLessThan(1);
    expect(moved[1][0]).toBeGreaterThan(0.95);
    expect(moved[1][1]).toBe(1);
    expect(movePoint(points, 0, 0.3, 0.2)[0][0]).toBeCloseTo(0.3);
  });

  it("keeps at least two points", () => {
    expect(removePoint(P, 0)).toBeNull();
    expect(removePoint(addPoint(P, 0.5, 0.5).points, 1)).toEqual(P);
  });

  it("a handle sets the slope on both sides, or one side when broken", () => {
    const { points } = addPoint(P, 0.5, 0.5);
    const both = setHandle(points, 1, "r", 0.6, 0.7, false); // slope 2, a fifth of the gap
    expect(both[1][4]).toBeCloseTo(2);
    expect(both[1][5]).toBeCloseTo(2);
    expect(both[1][3]).toBeCloseTo(0.2);
    const one = setHandle(points, 1, "l", 0.4, 0.45, true); // slope 0.5 on the left only
    expect(one[1][4]).toBeCloseTo(0.5);
    expect(one[1][5]).toBeCloseTo(points[1][5]);
  });

  it("a double-click turns a point into a corner and back", () => {
    const corner = toggleCorner(P, 0);
    expect([corner[0][2], corner[0][3]]).toEqual([0, 0]);
    expect(toggleCorner(corner, 0)[0][3]).toBeCloseTo(1 / 3);
  });

  it("finds the input that tone takes to a value", () => {
    expect(tone(toneInverse(0.7, 0.8, 0.4), 0.8, 0.4)).toBeCloseTo(0.7);
  });
});

describe("adjusting a small picture as the engine does", () => {
  const base = { exposure: 0, contrast: 0, saturation: 0, hue: 0, invert: false, curves: {} };
  const px = (...v: number[]) => new Uint8ClampedArray(v);

  it("bends grey with the All curve and leaves alpha", () => {
    const lift: CurvePoint[] = [DEFAULT_POINTS[0], [0.5, 0.75, 1 / 3, 1 / 3, 0, 0], DEFAULT_POINTS[1]];
    expect([...adjustPixels(px(128, 128, 128, 200), { ...base, curves: { all: { points: lift } } })]).toEqual([191, 191, 191, 200]);
  });

  it("turns red into green at +120° and bends alpha with its own curve", () => {
    expect([...adjustPixels(px(255, 0, 0, 64), { ...base, hue: 120, curves: { a: { exposure: 1 } } })]).toEqual([0, 255, 0, 128]);
  });
});
