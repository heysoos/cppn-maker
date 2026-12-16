import { describe, expect, it } from "vitest";
import { cutShort, overlap, sharedLinks, shortOf } from "./audit";

describe("layout audit helpers", () => {
  it("finds rectangles that overlap, not ones that only touch", () => {
    const a = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(overlap(a, { left: 5, top: 5, right: 20, bottom: 20 })).toBe(true);
    expect(overlap(a, { left: 10, top: 0, right: 20, bottom: 10 })).toBe(false);
  });

  it("flags a link on more than a pair of separate elements, not one nested in its own link", () => {
    const z = { link: "z", inside: [] };
    expect(sharedLinks([z, z, z, { link: "a", inside: [] }])).toEqual(["z"]);
    expect(sharedLinks([z, z])).toEqual([]); // a picture part and its setting
    expect(sharedLinks([{ link: "out", inside: [] }, { link: "out", inside: ["out"] }])).toEqual([]);
  });

  it("flags text wider than its box unless the box scrolls", () => {
    expect(cutShort({ scroll: 140, client: 120, overflow: "hidden" })).toBe(true);
    expect(cutShort({ scroll: 120.6, client: 120, overflow: "hidden" })).toBe(false);
    expect(cutShort({ scroll: 300, client: 120, overflow: "auto" })).toBe(false);
    expect(cutShort({ scroll: 140, client: 0, overflow: "visible" })).toBe(false);
  });

  it("says how far a row falls short of its container", () => {
    expect(shortOf(200, 300)).toBe(100);
    expect(shortOf(299.5, 300)).toBe(0);
  });
});
