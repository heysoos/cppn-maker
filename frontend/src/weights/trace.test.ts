import { describe, expect, it } from "vitest";
import { decodeTrace, smoothSeries, traceBand, traceRange, traceSeries } from "./trace";

const b64 = (v: number[]) => {
  const bytes = new Uint8Array(Float32Array.from(v).buffer);
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
};

// two points, two layers of 10 and 30 parameters; per layer: Δ+, Δ-, ∇+, ∇-
const raw = {
  steps: [5, 10],
  sizes: [10, 30],
  values: b64([
    0.1, -0.2, 1, -1, /* */ 0.3, -0.1, 2, 0,
    0.4, -0.4, 0, -3, /* */ 0.0, -0.8, 1, -1,
  ]),
};

describe("traces of the change and the gradient", () => {
  it("decodes the engine's points", () => {
    const t = decodeTrace(raw)!;
    expect(t.steps).toEqual([5, 10]);
    expect(t.layers).toBe(2);
    expect(t.values.length).toBe(16);
    expect(decodeTrace(undefined)).toBeNull();
    expect(decodeTrace({ steps: [], sizes: [], values: "" })).toBeNull();
  });

  it("gives one layer's +, - and |x|, or the whole net's weighted by size", () => {
    const t = decodeTrace(raw)!;
    const one = traceSeries(t, "delta", 1);
    expect(one.pos).toEqual([0.3, 0].map(Math.fround));
    expect(one.neg.map((v) => +v.toFixed(6))).toEqual([-0.1, -0.8]);
    expect(one.mag.map((v) => +v.toFixed(6))).toEqual([0.4, 0.8]);
    const g = traceSeries(t, "grad", 0);
    expect(g.pos).toEqual([1, 0]);
    expect(g.neg).toEqual([-1, -3]);
    const all = traceSeries(t, "delta", null);
    expect(all.pos[0]).toBeCloseTo((0.1 * 10 + 0.3 * 30) / 40);
    expect(all.neg[1]).toBeCloseTo((-0.4 * 10 - 0.8 * 30) / 40);
    expect(all.mag[1]).toBeCloseTo(all.pos[1] - all.neg[1]);
    expect(traceSeries(t, "delta", 7).pos).toEqual(traceSeries(t, "delta", null).pos); // no such layer: the whole net
  });

  it("fits the zero line, the areas and the magnitude in the box", () => {
    const [lo, hi] = traceRange({ steps: [1, 2], pos: [0.2, 0.1], neg: [-0.1, -0.5], mag: [0.3, 0.6] });
    expect(lo).toBeCloseTo(-0.5);
    expect(hi).toBeCloseTo(0.6);
    const [lo0, hi0] = traceRange({ steps: [1], pos: [0], neg: [0], mag: [0] });
    expect(hi0).toBeGreaterThan(lo0); // never an empty range
    // a few early spikes do not flatten the rest: the range can leave out the top few points
    const mag = [50, 40, ...Array.from({ length: 98 }, () => 1)];
    const spiky = { steps: mag.map((_, k) => k), pos: mag.map((v) => v / 2), neg: mag.map((v) => -v / 2), mag };
    expect(traceRange(spiky)[1]).toBe(50);
    const [lo2, hi2] = traceRange(spiky, 0.97);
    expect(hi2).toBe(1);
    expect(lo2).toBe(-0.5);
  });

  it("follows what is pointed at: a band, a link, a neuron's or a column's incoming band", () => {
    expect(traceBand({ band: 2, hl: null, hover: null, focus: null })).toBe(2);
    expect(traceBand({ band: null, hl: { l: 1 }, hover: null, focus: null })).toBe(1);
    expect(traceBand({ band: null, hl: null, hover: { col: 3, i: 0 }, focus: null })).toBe(2);
    expect(traceBand({ band: null, hl: null, hover: { col: 2 }, focus: null })).toBe(1);
    expect(traceBand({ band: null, hl: null, hover: { col: 0 }, focus: null })).toBeNull(); // the inputs: the whole net
    expect(traceBand({ band: null, hl: null, hover: null, focus: { col: 1 } })).toBe(0);
    expect(traceBand({ band: null, hl: null, hover: null, focus: null })).toBeNull();
  });

  it("smooths a noisy series, keeping |x| = + minus -", () => {
    const s = smoothSeries({ steps: [1, 2, 3], pos: [1, 0, 0], neg: [0, -1, 0], mag: [1, 1, 0] }, 0.5);
    expect(s.pos).toEqual([1, 0.5, 0.25]);
    expect(s.neg).toEqual([0, -0.5, -0.25]);
    expect(s.mag).toEqual([1, 1, 0.5]);
    expect(s.steps).toEqual([1, 2, 3]);
  });
});
