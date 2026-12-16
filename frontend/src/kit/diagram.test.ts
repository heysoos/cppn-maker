import { describe, expect, it } from "vitest";
import { ACTIVATIONS, activationHelp, activationPath, activationValue, layerGlyph } from "./glyphs";
import { netGeometry } from "./netGeometry";

describe("activation glyphs", () => {
  it("know every activation the engine has", () =>
    expect([...ACTIVATIONS].sort()).toEqual(["abs", "cos", "finer", "gabor", "gauss", "none", "sigmoid", "sin", "tanh"]));
  it("draw gauss as a bell", () => {
    const v = [-2, -1, 0, 1, 2].map((t) => activationValue("gauss", t));
    expect(v[2]).toBeCloseTo(1);
    expect(v[0]).toBeLessThan(-0.9);
    expect(v[1]).toBeCloseTo(v[3]);
  });
  it("draw gabor as a ripple that dies away", () => {
    expect(activationValue("gabor", 0)).toBeCloseTo(1);
    expect(Math.min(...[0.5, 0.75, 1].map((t) => activationValue("gabor", t)))).toBeLessThan(-0.2);
    expect(Math.abs(activationValue("gabor", 2))).toBeLessThan(0.1);
  });
  it("draw finer as a wave that gets faster away from 0", () => {
    const crossings = (from: number, to: number) => {
      let n = 0;
      for (let t = from; t < to; t += 0.01) if (Math.sign(activationValue("finer", t)) !== Math.sign(activationValue("finer", t + 0.01))) n++;
      return n;
    };
    expect(crossings(1, 2)).toBeGreaterThan(crossings(0.01, 1));
  });
  it("say what each activation does, briefly", () =>
    ACTIVATIONS.forEach((a) => {
      expect(activationHelp(a).length).toBeGreaterThan(5);
      expect(`Layer 12's activation, sigmoid: ${activationHelp(a)}. The weights stay.`.length).toBeLessThanOrEqual(120);
    }));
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
  it("gives a colour image one pill per channel, each tagged", () => {
    const rgb = netGeometry({ inputs: ["x"], images: [{ index: 0, tag: "R" }, { index: 0, tag: "G" }, { index: 0, tag: "B" }], zDim: 8, widths: [8], width: 376, height: 196 });
    expect(rgb.pills.map((p) => [p.link, p.tag])).toEqual([["input:0", ""], ["image:0", "R"], ["image:0", "G"], ["image:0", "B"], ["z", ""]]);
    expect(new Set(rgb.pills.map((p) => p.key)).size).toBe(5);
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
    // a multiplicative filter network multiplies sine filters in on every layer, fixed
    expect(layerGlyph({ activation: "mfn", activations: ["tanh"] }, 0)).toEqual({ name: "sin", cycles: false });
    expect(layerGlyph({ activation: "tanh", activations: null }, 2)).toEqual({ name: "tanh", cycles: true });
  });
  it("show a sine network as sine on every layer, fixed", () => {
    expect(layerGlyph({ activation: "sine", activations: ["none", "tanh"] }, 1)).toEqual({ name: "sin", cycles: false });
  });
});
