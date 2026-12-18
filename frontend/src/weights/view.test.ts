import { describe, expect, it } from "vitest";
import { wire, wireDist2, wirePoint, allParams, barRange, columnSizes, inputGroups, decode, cellAt, cellGrid, hit, layout, neuronLabel, outgoing, topInputs, weight } from "./view";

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
  it("gathers every weight and bias", () => {
    expect(Array.from(allParams(decode(RAW))).sort()).toEqual([-0.9, -0.4, -1, 0.1, 0.2, 0.25, 0.3, 0.5, 2].map((v) => Math.fround(v)).sort());
  });

  it("condenses many Fourier inputs into one block, keeping the others", () => {
    const labels = ["cos 1", "cos 2", "cos 3", "sin 1", "sin 2", "sin 3", "z1", "z2"];
    const g = inputGroups(labels, 4)!;
    expect(g.names).toEqual(["6 fourier", "z1", "z2"]);
    expect(g.of).toEqual([0, 0, 0, 0, 0, 0, 1, 2]);
    expect(g.members).toEqual([[0, 1, 2, 3, 4, 5], [6], [7]]);
    expect(inputGroups(labels, 8)).toBeNull(); // too few to condense
    expect(inputGroups(["x", "y", "r"], 2)).toBeNull();
  });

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

  it("reads a neuron's outgoing weights from the next layer", () => {
    const view = decode(RAW);
    expect(outgoing(view, 1, 0)).toEqual([2]); // layer 1's first neuron feeds the output with 2
    expect(outgoing(view, 1, 1)).toEqual([-1]);
    expect(outgoing(view, 2, 0)).toEqual([]); // the output feeds nothing
  });

  it("lays a neuron's weights out as square cells that fit the box, never huge", () => {
    expect(cellGrid(3, 300, 100)).toEqual({ cols: 3, rows: 1, size: 18 }); // a few: one row of 18 px cells
    const g = cellGrid(256, 290, 90);
    expect(g.cols * g.size).toBeLessThanOrEqual(290);
    expect(g.rows * g.size).toBeLessThanOrEqual(90);
    expect(g.cols * g.rows).toBeGreaterThanOrEqual(256);
    expect(g.size).toBeGreaterThanOrEqual(7); // as large as fits: 256 cells in 290 x 90 leaves about 9 px
    expect(cellAt(g, g.size * 2.5, g.size * 1.5, 256)).toBe(g.cols + 2);
    expect(cellAt(g, -1, 0, 256)).toBeNull();
    expect(cellAt(cellGrid(5, 300, 100), 18 * 4.5, 18 * 0.5, 5)).toBe(4);
    expect(cellAt(cellGrid(5, 300, 100), 18 * 5.5, 18 * 0.5, 5)).toBeNull(); // past the last cell
  });

  it("packs a dense column into the height", () => {
    const [col] = layout([512], 100, 200, 10);
    expect(Math.min(...col.ys)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...col.ys)).toBeLessThanOrEqual(190);
  });
});

describe("wire", () => {
  it("leaves and arrives level, crossing the straight line at its middle", () => {
    const w = wire([0, 0], [100, 40]);
    expect(w).toEqual([50, 0, 50, 40]);
    expect(wirePoint([0, 0], [100, 40], 0.5)).toEqual([50, 20]);
  });
  it("is near points on the curve and far from points on the straight chord", () => {
    const a: [number, number] = [0, 0];
    const b: [number, number] = [100, 100];
    const [x, y] = wirePoint(a, b, 0.2);
    expect(wireDist2(a, b, x, y)).toBeLessThan(1);
    expect(wireDist2(a, b, 20, 20)).toBeGreaterThan(25);
  });
});
