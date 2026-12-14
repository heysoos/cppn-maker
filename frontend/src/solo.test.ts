import { describe, expect, it } from "vitest";
import type { Doc, Layer } from "./protocol";
import { soloDoc, soloLayer, toggleSolo } from "./solo";

const layer = (id: string, more: Partial<Layer> = {}) => ({ id, name: id, kind: "cppn", visible: true, opacity: 0.8, blend: "screen", target: false, clip: false, mask: null, ...more }) as unknown as Layer;
const doc = { canvas: { width_px: 30, height_px: 20 }, layers: [layer("a"), layer("b", { visible: false, clip: true }), layer("c", { target: true })] } as unknown as Doc;

describe("showing one layer by itself", () => {
  it("leaves the document alone when no layer is soloed, or the soloed one is gone", () => {
    expect(soloDoc(doc, null)).toBe(doc);
    expect(soloDoc(doc, "gone")).toBe(doc);
    expect(soloLayer(doc, "gone")).toBeNull();
  });

  it("shows only that layer", () => {
    expect(soloDoc(doc, "a").layers.map((l) => l.id)).toEqual(["a"]);
    expect(soloDoc(doc, "a").canvas).toBe(doc.canvas);
  });

  it("shows it even when it is hidden, clipped to another layer, or a target", () => {
    expect(soloDoc(doc, "b").layers[0]).toMatchObject({ id: "b", visible: true, clip: false });
    expect(soloDoc(doc, "c").layers[0]).toMatchObject({ id: "c", visible: true, target: false });
  });

  it("keeps how the layer itself looks: its opacity, blend and mask", () => {
    expect(soloDoc(doc, "a").layers[0]).toMatchObject({ opacity: 0.8, blend: "screen", mask: null });
  });

  it("does not change the document it was given", () => {
    soloDoc(doc, "b");
    expect(doc.layers[1]).toMatchObject({ visible: false, clip: true });
    expect(doc.layers).toHaveLength(3);
  });
});

describe("turning solo on and off", () => {
  it("soloes a layer, swaps to another, and comes back to everything on the same layer again", () => {
    expect(toggleSolo(null, "a")).toBe("a");
    expect(toggleSolo("a", "b")).toBe("b");
    expect(toggleSolo("a", "a")).toBeNull();
  });
});
