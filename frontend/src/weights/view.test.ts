import { describe, expect, it } from "vitest";
import { barRange, columnSizes, decode, hit, layout, neuronLabel, topInputs, weight } from "./view";

const b64 = (values: number[]) => {
  const bytes = new Uint8Array(new Float32Array(values).buffer);
  return btoa(String.fromCharCode(...bytes));
};

const RAW = {
  layers: [
    { rows: 2, cols: 3, w: b64([0.1, -0.9, 0.3, 0.5, 0.2, -0.4]), b: null },
    { rows: 1, cols: 2, w: b64([2, -1]), b: b64([0.25]) },
  ],
  inputs: ["x", "y", "z1"],
  outputs: ["v"],
  version: 3,
  original: false,
};

describe("weights view", () => {
  it("decodes the matrices and reads one weight", () => {
    const view = decode(RAW);
    expect(view.layers[0].w.length).toBe(6);
    expect(weight(view.layers[0], 1, 2)).toBeCloseTo(-0.4);
    expect(view.layers[1].b?.[0]).toBeCloseTo(0.25);
    expect(view.layers[0].b).toBeNull();
  });

  it("has a column for the inputs and one per layer, labelled", () => {
    const view = decode(RAW);
    expect(columnSizes(view)).toEqual([3, 2, 1]);
    expect(neuronLabel(view, 0, 2)).toBe("z1");
    expect(neuronLabel(view, 1, 0)).toBe("n1");
    expect(neuronLabel(view, 2, 0)).toBe("v");
  });

  it("finds a neuron's strongest inputs", () => {
    const view = decode(RAW);
    expect(topInputs(view.layers[0], 0, 2)).toEqual([1, 2]);
    expect(topInputs(view.layers[0], 1, 5)).toEqual([0, 2, 1]);
  });

  it("gives bars a symmetric range a little past the largest value", () => {
    expect(barRange([0.1, -0.3])).toBe(1);
    expect(barRange([2.2, -0.3])).toBe(3);
    expect(barRange([])).toBe(1);
  });

  it("lays the columns out and finds the neuron under the mouse", () => {
    const cols = layout([3, 2, 1], 300, 100, 10);
    expect(cols.length).toBe(3);
    expect(cols[0].x).toBe(10);
    expect(cols[2].x).toBe(290);
    expect(cols[0].ys.length).toBe(3);
    expect(cols[2].ys[0]).toBeCloseTo(50);
    expect(hit(cols, 290, 50)).toEqual({ column: 2, index: 0 });
    expect(hit(cols, 150, 2)).toBeNull();
  });

  it("packs a dense column into the height", () => {
    const [col] = layout([512], 100, 200, 10);
    expect(Math.min(...col.ys)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...col.ys)).toBeLessThanOrEqual(190);
  });
});
