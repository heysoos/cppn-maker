import { describe, expect, it } from "vitest";
import type { ImageInput, Layer } from "../protocol";
import { CHANNEL_WIDTH, imageSourceOptions, inputColumns, imagePills } from "./imageInputs";

const layer = (id: string, name: string) => ({ id, name }) as Layer;
const net = (image_inputs: ImageInput[]) => ({ inputs: ["x", "y"], image_inputs });

describe("image inputs", () => {
  it("count one, three or four network inputs by their channels; old ones count as grey", () => {
    expect(CHANNEL_WIDTH).toEqual({ grey: 1, rgb: 3, rgba: 4 });
    expect(inputColumns(net([{ asset: "a", gain: 1 }, { asset: "", gain: 1, layer: "p", channels: "rgb" }]))).toBe(2 + 1 + 3);
  });

  it("can be made from an image or any other layer, never the layer itself", () => {
    const layers = [layer("me", "Net"), layer("p", "Paint"), layer("q", "Photo")];
    const opts = imageSourceOptions("me", layers, { asset: "a", gain: 1 });
    expect(opts.map((o) => o.value)).toEqual(["image", "pick", "q", "p"]);
    expect(opts[0].label).toBe("Image");
    const fromLayer = imageSourceOptions("me", layers, { asset: "", gain: 1, layer: "gone" });
    expect(fromLayer.map((o) => o.value)).toEqual(["pick", "q", "p", "gone"]);
    expect(fromLayer.at(-1)!.label).toBe("A layer that is gone");
  });

  it("show one pill per channel in the diagram, tagged by channel", () => {
    expect(imagePills([{ asset: "a", gain: 1 }, { asset: "b", gain: 1, channels: "rgba" }])).toEqual([
      { index: 0, tag: "" },
      { index: 1, tag: "R" },
      { index: 1, tag: "G" },
      { index: 1, tag: "B" },
      { index: 1, tag: "A" },
    ]);
  });
});
