import { describe, expect, it } from "vitest";
import type { Doc, Effect, EffectSpec, Layer, Region } from "../protocol";
import { isFresh, paddedRegion, wantedRegion, type View } from "../render/scheduler";
import { problems } from "../settings/spec";
import { settingsFor } from "./catalogue";
import { planPasses } from "./runner";
import { layerReach, stackReach } from "./space";

const blur: EffectSpec = {
  kind: "blur",
  label: "Blur",
  group: "Blur",
  help: "Softens the picture.",
  training: "exact",
  training_note: "",
  local: false,
  picture: "split",
  reach: { param: "radius", factor: 3 },
  params: [{ name: "radius", kind: "amount", label: "Radius", help: "How far the blur spreads.", default: 0.01, min: 0, max: 0.1, choices: [], unit: "size" }],
  passes: ["a", "b"],
  icon: "<svg/>",
  example: false,
};

describe("settingsFor", () => {
  it("turns blur's radius into one amount setting", () => {
    const s = settingsFor(blur);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: "amount", label: "Radius", min: 0, max: 0.1, default: 0.01 });
    expect(problems(s[0])).toEqual([]);
  });
});

const fx = (kind: string, enabled = true, params: Effect["params"] = {}): Effect => ({ id: `fx-${kind}`, kind, enabled, params });

describe("planPasses", () => {
  it("runs each pass of the enabled, known effects in stack order", () => {
    const plan = planPasses([fx("blur"), fx("nonesuch"), fx("blur", false)], { blur });
    expect(plan).toEqual([
      { kind: "blur", pass: 0 },
      { kind: "blur", pass: 1 },
    ]);
  });
});

describe("stackReach", () => {
  it("sums factor x the clamped param over the enabled, known effects, like the engine's stack_reach", () => {
    expect(stackReach([fx("blur")], { blur })).toBeCloseTo(3 * 0.01, 12); // the default radius
    expect(stackReach([fx("blur", true, { radius: 5 })], { blur })).toBeCloseTo(3 * 0.1, 12); // clamped to max
    expect(stackReach([fx("blur"), fx("blur", false), fx("nonesuch")], { blur })).toBeCloseTo(0.03, 12);
    expect(stackReach([fx("blur"), fx("blur", true, { radius: 0.02 })], { blur })).toBeCloseTo(0.09, 12);
  });

  it("is 0 for local effects and infinite for effects that read anywhere", () => {
    const local = { ...blur, kind: "local", reach: 0 as const };
    const anywhere = { ...blur, kind: "anywhere", reach: "inf" as const };
    const plus = { ...blur, kind: "plus", reach: { param: "radius", factor: 2, plus: "radius" } };
    expect(stackReach([fx("local")], { local })).toBe(0);
    expect(stackReach([fx("blur"), fx("anywhere")], { blur, anywhere })).toBe(Infinity);
    expect(stackReach([fx("plus", true, { radius: 0.05 })], { plus })).toBeCloseTo(0.15, 12);
  });

  it("counts a layer's active effects at its scale", () => {
    const layer = { effects: [fx("blur")], effects_on: true, transform: { tx: 0, ty: 0, rotation: 0, scale: 2 } } as unknown as Layer;
    expect(layerReach(layer, { blur })).toBeCloseTo(0.06, 12);
    expect(layerReach({ ...layer, effects_on: false }, { blur })).toBe(0);
  });
});

describe("paddedRegion", () => {
  // a 3 x 2 canvas: x in [-1.5, 1.5], y in [-1, 1]
  const doc = { canvas: { width_px: 600, height_px: 400 } } as Doc;
  const inside: Region = { x0: -0.5, y0: -0.5, x1: 0.5, y1: 0.5, width: 500, height: 500 };
  const reach = 3 * 0.01;

  it("grows each side by ceil(reach * 2 / pixel size) pixels inside the canvas", () => {
    const n = Math.ceil((reach * 2) / 0.002);
    expect(n).toBe(30);
    const r = paddedRegion(inside, reach, doc);
    expect(r.width).toBe(500 + 2 * n);
    expect(r.height).toBe(500 + 2 * n);
    expect(r.x0).toBeCloseTo(-0.5 - n * 0.002, 12);
    expect(r.y1).toBeCloseTo(0.5 + n * 0.002, 12);
  });

  it("does not grow past the canvas edge, and pads an infinite reach out to it", () => {
    const whole: Region = { x0: -1.5, y0: -1, x1: 1.5, y1: 1, width: 600, height: 400 };
    expect(paddedRegion(whole, reach, doc)).toEqual(whole);
    const atLeft: Region = { ...inside, x0: -1.5, x1: -0.5 };
    const r = paddedRegion(atLeft, reach, doc);
    expect(r.x0).toBe(-1.5);
    expect(r.width).toBe(500 + 30);
    const all = paddedRegion(inside, Infinity, doc);
    expect([all.x0, all.y0, all.x1, all.y1].map((v) => +v.toFixed(9))).toEqual([-1.5, -1, 1.5, 1]);
    expect(all.width).toBe(1500);
    expect(all.height).toBe(1000);
    expect(paddedRegion(inside, 0, doc)).toEqual(inside);
  });

  it("lowers the resolution rather than going past maxSide pixels", () => {
    const fine: Region = { ...inside, width: 4090, height: 4090 };
    const r = paddedRegion(fine, reach, doc);
    expect(Math.max(r.width, r.height)).toBe(4096);
    const all = paddedRegion(fine, Infinity, doc);
    expect(all.width).toBe(4096);
    expect(all.height).toBe(Math.round(4096 / 1.5));
    expect([all.x0, all.x1].map((v) => +v.toFixed(9))).toEqual([-1.5, 1.5]);
  });
});

describe("scheduling with reach", () => {
  const doc = { canvas: { width_px: 600, height_px: 400 } } as Doc;
  const view: View = { cx: 0, cy: 0, zoom: 2000, width: 800, height: 600, dpr: 1 };

  it("keeps a padded raster, and replaces one that no longer holds the reach around what is on screen", () => {
    const want = wantedRegion(doc, view)!;
    const reach = 0.05;
    expect(isFresh({ key: "k", region: paddedRegion(want, reach, doc) }, "k", doc, view, reach)).toBe(true);
    expect(isFresh({ key: "k", region: want }, "k", doc, view, reach)).toBe(false); // a pan inside the padding would show its edge
    expect(isFresh({ key: "k", region: want }, "k", doc, view)).toBe(true);
    // an unbounded reach asks for the whole canvas at a capped resolution: that raster is fresh, not asked for again
    expect(isFresh({ key: "k", region: paddedRegion(want, Infinity, doc) }, "k", doc, view, Infinity)).toBe(true);
  });
});
