import { describe, expect, it } from "vitest";
import { fanOut, pickLayers, placeGroup } from "./multi";
import type { Command, Layer } from "./protocol";

const order = ["a", "b", "c", "d", "e"];
const T = (tx: number, ty: number, rotation = 0, scale = 1) => ({ tx, ty, rotation, scale });

describe("pickLayers", () => {
  it("a plain click selects one layer", () => {
    expect(pickLayers(order, ["a", "b"], "b", "d", "only")).toEqual(["d"]);
  });
  it("Ctrl-click adds or removes one layer, the clicked one becoming the main one", () => {
    expect(pickLayers(order, ["a"], "a", "c", "toggle")).toEqual(["a", "c"]);
    expect(pickLayers(order, ["a", "c"], "c", "a", "toggle")).toEqual(["c"]);
    expect(pickLayers(order, ["a"], "a", "a", "toggle")).toEqual(["a"]); // never nothing
  });
  it("Shift-click selects everything from the main layer to the clicked one", () => {
    expect(pickLayers(order, ["b"], "b", "d", "range")).toEqual(["b", "c", "d"]);
    expect(pickLayers(order, ["d"], "d", "b", "range")).toEqual(["d", "c", "b"]);
    expect(pickLayers(order, [], null, "c", "range")).toEqual(["c"]);
  });
});

describe("placeGroup", () => {
  const starts = [
    { id: "a", transform: T(0, 0) },
    { id: "b", transform: T(1, 0, 0.5, 2) },
  ];
  it("moves every layer by the same amount", () => {
    expect(placeGroup(starts, { kind: "move", dx: 0.5, dy: -1 })).toEqual([
      { id: "a", transform: { tx: 0.5, ty: -1 } },
      { id: "b", transform: { tx: 1.5, ty: -1 } },
    ]);
  });
  it("rotates the group about one point, turning each layer too", () => {
    const [a, b] = placeGroup(starts, { kind: "rotate", pivot: [0, 0], angle: Math.PI / 2 });
    expect(a.transform).toEqual({ tx: 0, ty: 0, rotation: Math.PI / 2 });
    expect(b.transform.tx).toBeCloseTo(0);
    expect(b.transform.ty).toBeCloseTo(1);
    expect(b.transform.rotation).toBeCloseTo(0.5 + Math.PI / 2);
  });
  it("scales the group about one point, so the gaps between layers scale too", () => {
    expect(placeGroup(starts, { kind: "scale", pivot: [0, 0], factor: 3 })).toEqual([
      { id: "a", transform: { tx: 0, ty: 0, scale: 3 } },
      { id: "b", transform: { tx: 3, ty: 0, scale: 6 } },
    ]);
  });
});

describe("fanOut", () => {
  const layers = [
    { id: "a", kind: "cppn" },
    { id: "b", kind: "image" },
    { id: "c", kind: "cppn" },
  ] as Layer[];
  it("applies a layer setting to every selected layer", () => {
    const cmd: Command = { op: "set_layer", id: "a", props: { opacity: 0.5 } };
    expect(fanOut(cmd, ["a", "b"], layers)).toEqual([cmd, { op: "set_layer", id: "b", props: { opacity: 0.5 } }]);
  });
  it("applies a network setting to the selected CPPN layers only", () => {
    const cmd: Command = { op: "set_net", id: "a", props: { coord_scale: 3 } };
    expect(fanOut(cmd, ["a", "b", "c"], layers)).toEqual([cmd, { op: "set_net", id: "c", props: { coord_scale: 3 } }]);
  });
  it("leaves alone what belongs to one layer: its name, its placement, edits to an unselected layer", () => {
    for (const cmd of [
      { op: "set_layer", id: "a", props: { name: "x" } },
      { op: "set_layer", id: "a", props: { transform: { tx: 1 } } },
      { op: "set_layer", id: "c", props: { opacity: 0.5 } },
      { op: "set_z", id: "a", z: [0] },
    ] as Command[]) {
      expect(fanOut(cmd, ["a", "b"], layers)).toEqual([cmd]);
    }
  });
});
