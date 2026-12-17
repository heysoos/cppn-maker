import { describe, expect, it } from "vitest";
import type { EffectSpec } from "../protocol";
import { needsGrid } from "./catalogue";

const cat = {
  threshold: { local: true, training: "soft" },
  blur: { local: false, training: "exact" },
  stub: { local: false, training: "skip" },
  mirror: { local: false, training: "exact", warp: true },
} as unknown as Record<string, EffectSpec>;
const layer = (kinds: string[], extra = {}) => ({ effects: kinds.map((kind) => ({ kind, enabled: true })), effects_on: true, train: { through_effects: true }, ...extra });

describe("needsGrid", () => {
  it("is true when a trained effect reads neighbours", () => {
    expect(needsGrid(layer(["threshold", "blur"]), cat)).toBe(true);
  });
  it("is false for local effects, skipped ones, a switch off, or training not going through", () => {
    expect(needsGrid(layer(["threshold"]), cat)).toBe(false);
    expect(needsGrid(layer(["stub"]), cat)).toBe(false);
    expect(needsGrid(layer(["blur"], { effects_on: false }), cat)).toBe(false);
    expect(needsGrid(layer(["blur"], { train: { through_effects: false } }), cat)).toBe(false);
  });
  it("is false for warps the network is asked through, unless a neighbour-reading effect comes first", () => {
    expect(needsGrid(layer(["mirror"]), cat)).toBe(false);
    expect(needsGrid(layer(["threshold", "mirror", "mirror"]), cat)).toBe(false);
    expect(needsGrid(layer(["mirror", "blur"]), cat)).toBe(true);
    expect(needsGrid(layer(["blur", "mirror"]), cat)).toBe(true);
  });
});
