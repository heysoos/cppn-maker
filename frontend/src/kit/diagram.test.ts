import { describe, expect, it } from "vitest";
import { ACTIVATIONS, activationPath, activationValue, layerGlyph } from "./glyphs";
import { netGeometry } from "./netGeometry";

describe("activation glyphs", () => {
  it("know every activation the engine has", () => expect([...ACTIVATIONS].sort()).toEqual(["abs", "cos", "none", "sigmoid", "sin", "tanh"]));
  it("tanh rises and stays within -1..1", () => {
    const v = [-2, -1, 0, 1, 2].map((t) => activationValue("tanh", t));
    expect(v).toEqual([...v].sort((a, b) => a - b));
    v.forEach((x) => expect(Math.abs(x)).toBeLessThanOrEqual(1));
  });
  it("draws a path inside its box", () => {
    const d = activationPath("sin", 2, 1, 24, 16);
    expect(d.startsWith("M2.0 ")).toBe(true);
    const ys = [...d.matchAll(/[ML][\d.]+ ([\d.-]+)/g)].map((m) => +m[1]);
    ys.forEach((y) => {
      expect(y).toBeGreaterThanOrEqual(1);
      expect(y).toBeLessThanOrEqual(17);
    });
  });
  it("an unknown name draws a straight line instead of failing", () => expect(activationPath("mystery", 0, 0, 10, 10)).toMatch(/^M/));
});

describe("network diagram", () => {
  const g = netGeometry({ inputs: ["x", "y", "r"], images: 1, zDim: 8, widths: [8, 32, 64], width: 376, height: 196 });
  it("has a pill for each input, each image and the latent", () => {
    expect(g.pills.map((p) => p.link)).toEqual(["input:0", "input:1", "input:2", "image:0", "z"]);
  });
  it("puts the layers left to right, inside the box", () => {
    const xs = g.layers.map((l) => l.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    g.layers.forEach((l) => {
      expect(l.top).toBeGreaterThan(0);
      expect(l.top + l.h).toBeLessThan(196);
    });
  });
  it("draws a wider layer taller", () => {
    expect(g.layers[1].h).toBeGreaterThan(g.layers[0].h);
    expect(g.layers[2].h).toBeGreaterThan(g.layers[1].h);
  });
  it("spaces many inputs so they still fit", () => {
    const many = netGeometry({ inputs: Array(8).fill("x"), images: 2, zDim: 8, widths: [16], width: 376, height: 196 });
    const ys = many.pills.map((p) => p.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...ys)).toBeLessThanOrEqual(186);
  });
});

describe("layer glyphs", () => {
  it("show a tanh network's chosen activations, and can be changed", () => {
    expect(layerGlyph({ activation: "tanh", activations: ["none", "sin"] }, 1)).toEqual({ name: "sin", cycles: true });
    expect(layerGlyph({ activation: "tanh", activations: null }, 0)).toEqual({ name: "none", cycles: true });
    expect(layerGlyph({ activation: "tanh", activations: null }, 2)).toEqual({ name: "tanh", cycles: true });
  });
  it("show a sine network as sine on every layer, fixed", () => {
    expect(layerGlyph({ activation: "sine", activations: ["none", "tanh"] }, 1)).toEqual({ name: "sin", cycles: false });
  });
});
