import { describe, expect, it } from "vitest";
import type { Doc, Layer } from "./protocol";
import { beforeEffect, isSoloing, soloDoc, toggleSolo } from "./solo";

const layer = (id: string, more: Partial<Layer> = {}) => ({ id, name: id, kind: "cppn", visible: true, opacity: 0.8, blend: "screen", target: false, clip: false, mask: null, ...more }) as unknown as Layer;
const doc = { canvas: { width_px: 30, height_px: 20 }, layers: [layer("a"), layer("b", { visible: false, clip: true }), layer("c", { target: true }), layer("d")] } as unknown as Doc;

describe("showing some layers by themselves", () => {
  it("leaves the document alone when no layer is soloed, or the soloed ones are gone", () => {
    expect(soloDoc(doc, [])).toBe(doc);
    expect(soloDoc(doc, ["gone"])).toBe(doc);
    expect(isSoloing(doc, ["gone"])).toBe(false);
    expect(isSoloing(doc, ["gone", "a"])).toBe(true);
  });

  it("shows only the soloed layers, in their own order", () => {
    expect(soloDoc(doc, ["d", "a"]).layers.map((l) => l.id)).toEqual(["a", "d"]);
    expect(soloDoc(doc, ["a"]).canvas).toBe(doc.canvas);
  });

  it("shows them even when hidden or a target", () => {
    expect(soloDoc(doc, ["b"]).layers[0]).toMatchObject({ id: "b", visible: true });
    expect(soloDoc(doc, ["c"]).layers[0]).toMatchObject({ id: "c", visible: true, target: false });
  });

  it("keeps a clip only when the layer it clips to is soloed too", () => {
    expect(soloDoc(doc, ["b"]).layers[0]).toMatchObject({ clip: false });
    expect(soloDoc(doc, ["a", "b"]).layers[1]).toMatchObject({ id: "b", clip: true });
  });

  it("keeps how each layer looks: its opacity, blend and mask", () => {
    expect(soloDoc(doc, ["a"]).layers[0]).toMatchObject({ opacity: 0.8, blend: "screen", mask: null });
  });

  it("does not change the document it was given", () => {
    soloDoc(doc, ["b"]);
    expect(doc.layers[1]).toMatchObject({ visible: false, clip: true });
    expect(doc.layers).toHaveLength(4);
  });
});

describe("turning solo on and off, layer by layer", () => {
  it("adds a layer to the solo, and takes it away again", () => {
    expect(toggleSolo([], "a")).toEqual(["a"]);
    expect(toggleSolo(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleSolo(["a", "b"], "a")).toEqual(["b"]);
    expect(toggleSolo(["b"], "b")).toEqual([]);
  });
});

describe("what an effect's eyedropper reads", () => {
  it("is the layer by itself, as it goes into that effect, at full opacity", () => {
    const fx = (id: string) => ({ id, kind: "blur", enabled: true, params: {} });
    const withFx = { ...doc, layers: [layer("a"), layer("b", { effects: [fx("e1"), fx("e2"), fx("e3")] } as Partial<Layer>), layer("c")] } as unknown as Doc;
    const seen = beforeEffect(withFx, { layer: "b", effect: "e2" });
    expect(seen.layers.map((l) => l.id)).toEqual(["b"]);
    expect(seen.layers[0]).toMatchObject({ visible: true, opacity: 1, blend: "normal", mask: null });
    expect(seen.layers[0].effects.map((e) => e.enabled)).toEqual([true, false, false]);
  });
});
