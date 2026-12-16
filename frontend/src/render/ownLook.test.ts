import { describe, expect, it } from "vitest";
import type { ColorAdjust, Effect, Layer } from "../protocol";
import { ownLook, stackFor, type Look, type RawPicture } from "./ownLook";

const plain: ColorAdjust = { exposure: 0, contrast: 0, saturation: 0, hue: 0, invert: false, curves: {} };
const pixels = () => new Uint8ClampedArray([200, 100, 0, 255, 10, 20, 30, 128]);
const raw = (): RawPicture => ({ pixels: pixels(), width: 2, height: 1 });
const look = (adjust: ColorAdjust, effects: Effect[] = [], effects_on = true): Look => ({ adjust, effects, effects_on, transform: { tx: 0, ty: 0, scale: 1, rotation: 0 } });
const fx = (id: string, enabled = true): Effect => ({ id, kind: "blur", enabled, params: { radius: 0.02 } });

describe("a small picture of a layer", () => {
  it("is the engine's pixels when the layer has no colour settings", () => {
    expect([...ownLook(raw(), look(plain))]).toEqual([...pixels()]);
  });

  it("shows the layer's colour settings, as the canvas does", () => {
    expect([...ownLook(raw(), look({ ...plain, invert: true }))]).toEqual([55, 155, 255, 255, 245, 235, 225, 128]);
    const darker = ownLook(raw(), look({ ...plain, exposure: -1 }));
    expect(darker[0]).toBe(100);
    expect(darker[3]).toBe(255); // how see-through it is stays
  });
});

describe("the effects a small picture shows", () => {
  const layer = (effects: Effect[], effects_on = true) => ({ effects, effects_on }) as Pick<Layer, "effects" | "effects_on">;

  it("are the layer's switched-on effects, in order", () => {
    expect(stackFor(layer([fx("a"), fx("b", false), fx("c")])).map((e) => e.id)).toEqual(["a", "c"]);
  });

  it("stop after the first `upTo` switched-on ones: a step's picture", () => {
    const l = layer([fx("a"), fx("b", false), fx("c"), fx("d")]);
    expect(stackFor(l, 0)).toEqual([]);
    expect(stackFor(l, 2).map((e) => e.id)).toEqual(["a", "c"]);
    expect(stackFor(l, 9).map((e) => e.id)).toEqual(["a", "c", "d"]);
  });

  it("are none while the layer's effects are switched off", () => {
    expect(stackFor(layer([fx("a"), fx("c")], false))).toEqual([]);
    expect(stackFor(layer([fx("a")], false), 1)).toEqual([]);
  });

  it("leave a layer without effects to its colour settings alone, with no GPU", () => {
    expect([...ownLook(raw(), look({ ...plain, invert: true }, [fx("a")], false))]).toEqual([55, 155, 255, 255, 245, 235, 225, 128]);
  });
});

describe("every small picture of a layer", () => {
  // The engine sends a layer's pixels before its colour settings; the canvas adds them. A view
  // that draws those pixels as they come shows the layer differently from the canvas.
  const sources = import.meta.glob(["../components/*.tsx", "../effects/*.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

  it("goes through the layer's colour settings and effects", () => {
    const drawers = Object.entries(sources).filter(([, text]) => /onFrame\("(thumb|variation)"/.test(text));
    expect(drawers.map(([path]) => path.split("/").pop()).sort()).toEqual(["EffectsTab.tsx", "LayerTab.tsx", "LayersPanel.tsx", "PresetGrid.tsx", "Variations.tsx"]);
    for (const [path, text] of drawers) {
      expect(/drawOwnLook\(/.test(text), `${path} draws a layer without its colour settings and effects`).toBe(true);
      // a look made of the colour settings alone leaves the effects out
      expect(/drawOwnLook\([^;]*\.adjust\b/.test(text), `${path} draws a layer with its colour settings but not its effects`).toBe(false);
    }
    for (const [path, text] of Object.entries(sources)) expect(/putImageData\(new ImageData\(new Uint8ClampedArray\(frame\.pixels\)/.test(text), `${path} draws the engine's pixels as they come`).toBe(false);
  });
});
