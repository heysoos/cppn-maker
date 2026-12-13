import { describe, expect, it } from "vitest";
import type { Doc } from "./protocol";
import { shownDoc } from "./targetView";

const doc = { canvas: {}, layers: [{ id: "a", opacity: 1, target: false }, { id: "b", opacity: 0.8, target: true }] } as unknown as Doc;

describe("shownDoc", () => {
  it("shows the picture without the target layers", () => {
    expect(shownDoc(doc, "picture").layers.map((l) => l.id)).toEqual(["a"]);
  });
  it("shows the target layers alone", () => {
    expect(shownDoc(doc, "target").layers.map((l) => l.id)).toEqual(["b"]);
  });
  it("lays the target half-transparent over the picture", () => {
    expect(shownDoc(doc, "both").layers.map((l) => [l.id, l.opacity])).toEqual([["a", 1], ["b", 0.4]]);
  });
  it("is the document itself when nothing is a target", () => {
    const plain = { ...doc, layers: doc.layers.slice(0, 1) };
    expect(shownDoc(plain, "both")).toBe(plain);
  });
});
