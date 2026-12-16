import { describe, expect, it } from "vitest";
import type { Layer } from "../protocol";
import { brushTarget, hasPixels } from "./kinds";

const base = { id: "a", name: "a", visible: true, opacity: 1, blend: "normal", mask: null } as unknown as Layer;
const cppn = { ...base, kind: "cppn" } as Layer;
const fill = { ...base, kind: "fill" } as Layer;
const imported = { ...base, kind: "image", asset: "x" } as Layer;
const pixels = { ...base, kind: "image", asset: "x", paint: true } as Layer;

describe("layer kinds", () => {
  it("only a layer of pixels has pixels to paint; CPPN, fill and imported images are live", () => {
    expect([cppn, fill, imported, pixels].map(hasPixels)).toEqual([false, false, false, true]);
  });
  it("the brush paints pixels only on a layer of pixels; asking for pixels on a live layer is locked", () => {
    expect(brushTarget(pixels, "layer")).toBe("layer");
    expect(brushTarget(pixels, "mask")).toBe("mask");
    expect(brushTarget(cppn, "mask")).toBe("mask");
    expect(brushTarget(cppn, "layer")).toBe("locked");
    expect(brushTarget(imported, "layer")).toBe("locked");
  });
});
