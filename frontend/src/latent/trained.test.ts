import { describe, expect, it } from "vitest";
import { noteTraining } from "./trained";

const layers = [{ id: "a", kind: "cppn", z: [1, 2] }, { id: "b", kind: "cppn", z: [3] }];

describe("the values a layer trained with", () => {
  it("are noted when its training starts, and kept after it stops", () => {
    let m = noteTraining(new Map(), null, "a", layers);
    expect(m.get("a")).toEqual([1, 2]);
    const changed = [{ id: "a", kind: "cppn", z: [9, 9] }, layers[1]];
    m = noteTraining(m, "a", "a", changed); // the same run carries on: what it started with stays
    expect(m.get("a")).toEqual([1, 2]);
    m = noteTraining(m, "a", null, changed);
    expect(m.get("a")).toEqual([1, 2]);
    m = noteTraining(m, null, "a", changed); // a new run notes the values again
    expect(m.get("a")).toEqual([9, 9]);
  });

  it("leaves the map alone when nothing starts", () => {
    const m = new Map<string, number[]>();
    expect(noteTraining(m, null, null, layers)).toBe(m);
  });
});
