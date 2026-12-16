import { describe, expect, it } from "vitest";
import cases from "../../../tests/fixtures/effect_space.json";
import type { EffectParam, EffectSpec } from "../protocol";
import { resolveParams, shortSide } from "./space";

const param = (p: Partial<EffectParam> & Pick<EffectParam, "name" | "kind">): EffectParam => ({
  label: "", help: "", default: 0, min: null, max: null, choices: [], unit: null, ...p,
});
const spec = (params: EffectParam[]): EffectSpec => ({
  kind: "t", label: "T", group: "Blur", help: "", training: "exact", training_note: "", local: false,
  picture: "split", reach: 0 as never, params, passes: [], icon: "", example: false,
});

describe("resolveParams matches the engine's Space", () => {
  it.each(cases.map((c, i) => [i, c] as const))("fixture case %i", (_i, c) => {
    const s = spec([
      param({ name: "size", kind: "amount", unit: "size", min: 0, max: 10 }),
      param({ name: "angle", kind: "amount", unit: "angle", min: -10, max: 10 }),
      param({ name: "at", kind: "point", unit: "point", default: [0, 0] }),
    ]);
    const out = resolveParams(s, { size: c.size, angle: c.angle, at: c.point }, c.region, c.transform, "short" in c ? (c.short as number) : 2);
    expect(out.p_size as number).toBeCloseTo(c.expect.px, 6);
    expect(out.p_angle as number).toBeCloseTo(c.expect.angle_px, 9);
    const at = out.p_at as number[];
    expect(at[0]).toBeCloseTo(c.expect.point_px[0], 6);
    expect(at[1]).toBeCloseTo(c.expect.point_px[1], 6);
  });

  it("has a portrait case, whose short side is its width", () => {
    expect(cases.some((c) => "short" in c && (c.short ?? 2) < 2)).toBe(true);
  });

  it("shortSide is the height unless the canvas is portrait", () => {
    expect(shortSide({ width_px: 300, height_px: 200 })).toBe(2);
    expect(shortSide({ width_px: 200, height_px: 400 })).toBe(1);
  });

  it("snaps a stepped amount to its step", () => {
    const s = spec([param({ name: "n", kind: "amount", default: 1, min: 1, max: 12, step: 1 })]);
    const c = cases[0];
    expect(resolveParams(s, { n: 3.4 }, c.region, c.transform, 2).p_n).toBe(3);
    expect(resolveParams(s, { n: 99 }, c.region, c.transform, 2).p_n).toBe(12);
  });

  it("fills defaults, clamps, and converts choices, flags and colours", () => {
    const s = spec([
      param({ name: "n", kind: "amount", default: 0.5, min: 0, max: 1 }),
      param({ name: "mode", kind: "choice", default: "a", choices: ["a", "b"] }),
      param({ name: "on", kind: "flag", default: false }),
      param({ name: "col", kind: "colour", default: "#ff8000" }),
    ]);
    const c = cases[0];
    const out = resolveParams(s, { n: 7, mode: "b", on: true }, c.region, c.transform, 2);
    expect(out.p_n).toBe(1);
    expect(out.p_mode).toBe(1);
    expect(out.p_on).toBe(1);
    expect(out.p_col as number[]).toEqual([1, 128 / 255, 0]);
    expect(resolveParams(s, { mode: "zzz" }, c.region, c.transform, 2).p_mode).toBe(0);
  });
});
