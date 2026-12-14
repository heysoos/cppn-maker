import { describe, expect, it } from "vitest";
import { joinColour, splitColour, stopsCss } from "./fill";
import type { Doc, FillLayer } from "./protocol";
import { applyLocal } from "./state/applyCmd";

describe("a fill colour with transparency", () => {
  it("splits into its colour and how opaque it is", () => {
    expect(splitColour("#ff0000")).toEqual({ rgb: "#ff0000", alpha: 1 });
    const half = splitColour("#FF000080");
    expect(half.rgb).toBe("#ff0000");
    expect(half.alpha).toBeCloseTo(128 / 255, 5);
  });

  it("is written without the transparency part when fully opaque", () => {
    expect(joinColour("#ff0000", 1)).toBe("#ff0000");
    expect(joinColour("#ff0000", 0.5)).toBe("#ff000080");
    expect(joinColour("#ff0000", 0)).toBe("#ff000000");
    expect(joinColour("#ff0000", 7)).toBe("#ff0000");
    expect(joinColour("#ff0000", -1)).toBe("#ff000000");
  });
});

describe("a gradient's preview", () => {
  it("lists the colours in order of position", () => {
    expect(stopsCss([[1, "#ffffff"], [0, "#000000"], [0.25, "#ff000080"]])).toBe("linear-gradient(90deg, #000000 0%, #ff000080 25%, #ffffff 100%)");
  });
});

describe("changing a fill before the engine answers", () => {
  const fill = { id: "f", kind: "fill", fill: "solid", color: "#808080", stops: [[0, "#000000"], [1, "#ffffff"]] } as unknown as FillLayer;
  const doc = { canvas: {}, layers: [{ id: "c", kind: "cppn" }, fill] } as unknown as Doc;

  it("changes only what was named, on that layer", () => {
    const next = applyLocal(doc, { op: "set_fill", id: "f", props: { fill: "radial" } });
    expect(next.layers[1]).toMatchObject({ fill: "radial", color: "#808080" });
    expect(next.layers[0]).toBe(doc.layers[0]);
  });

  it("leaves other kinds of layer alone", () => {
    const next = applyLocal(doc, { op: "set_fill", id: "c", props: { color: "#000000" } });
    expect(next.layers[0]).not.toHaveProperty("color");
  });
});
