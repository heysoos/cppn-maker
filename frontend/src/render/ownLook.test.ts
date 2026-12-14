import { describe, expect, it } from "vitest";
import type { ColorAdjust } from "../protocol";
import { ownLook } from "./ownLook";

const plain: ColorAdjust = { exposure: 0, contrast: 0, saturation: 0, hue: 0, invert: false, curves: {} };
const pixels = () => new Uint8ClampedArray([200, 100, 0, 255, 10, 20, 30, 128]);

describe("a small picture of a layer", () => {
  it("is the engine's pixels when the layer has no colour settings", () => {
    expect([...ownLook(pixels(), plain)]).toEqual([...pixels()]);
  });

  it("shows the layer's colour settings, as the canvas does", () => {
    expect([...ownLook(pixels(), { ...plain, invert: true })]).toEqual([55, 155, 255, 255, 245, 235, 225, 128]);
    const darker = ownLook(pixels(), { ...plain, exposure: -1 });
    expect(darker[0]).toBe(100);
    expect(darker[3]).toBe(255); // how see-through it is stays
  });
});

describe("every small picture of a layer", () => {
  // The engine sends a layer's pixels before its colour settings; the canvas adds them. A view
  // that draws those pixels as they come shows the layer differently from the canvas.
  const sources = import.meta.glob("../components/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

  it("goes through the layer's colour settings", () => {
    const drawers = Object.entries(sources).filter(([, text]) => /onFrame\("(thumb|variation)"/.test(text));
    expect(drawers.map(([path]) => path.split("/").pop()).sort()).toEqual(["LayerTab.tsx", "LayersPanel.tsx", "PresetGrid.tsx", "Variations.tsx"]);
    for (const [path, text] of drawers) expect(/drawOwnLook\(|adjustPixels\(/.test(text), `${path} draws a layer without its colour settings`).toBe(true);
    for (const [path, text] of Object.entries(sources)) expect(/putImageData\(new ImageData\(new Uint8ClampedArray\(frame\.pixels\)/.test(text), `${path} draws the engine's pixels as they come`).toBe(false);
  });
});
