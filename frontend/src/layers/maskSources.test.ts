import { describe, expect, it } from "vitest";
import type { Layer } from "../protocol";
import { maskSource, maskSources } from "./maskSources";

const layer = (id: string, mask: Layer["mask"] = null) => ({ id, name: `L${id}`, mask }) as unknown as Layer;
const imageMask = { asset: "x", transform: { tx: 0, ty: 0, rotation: 0, scale: 1 }, invert: false, linked: true, channel: "luma" } as const;

describe("mask sources", () => {
  it("offers nothing, an image, this layer, then the others top first", () => {
    const layers = [layer("a"), layer("b"), layer("c")];
    expect(maskSources(layers[1], layers).map((o) => o.label)).toEqual(["Nothing", "An image…", "This layer", "Lc", "La"]);
  });

  it("names a source layer that is gone, and reads what the mask is made from", () => {
    const gone = layer("a", { ...imageMask, asset: "", layer: "zz" });
    expect(maskSources(gone, [gone]).at(-1)).toEqual({ value: "zz", label: "A layer that is gone" });
    expect(maskSource(gone)).toBe("zz");
    expect(maskSource(layer("a", imageMask))).toBe("image");
    expect(maskSource(layer("a"))).toBe("");
  });
});
