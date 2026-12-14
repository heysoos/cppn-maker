import { describe, expect, it } from "vitest";
import { cellsAcross, patchCaption, spriteAt, type Patches } from "./patches";
import { DEFAULT_TRAIN } from "./protocol";
import { TRAIN } from "./settings/train";

const live: Patches = { count: 8, size: 64, rows: 2, step: 1240, zoom: [1.52, 3.214], boxes: [], sheet: "data:image/png;base64,AAAA" };

describe("the picture of one patch, cut from the sheet of all of them", () => {
  it("shows the whole sheet scaled so that one patch fills the cell", () => {
    expect(spriteAt(0, 0, 8, 2).backgroundSize).toBe("800% 200%");
    expect(spriteAt(0, 0, 1, 1).backgroundSize).toBe("100% 100%");
  });

  it("slides the sheet to the patch and its row", () => {
    expect(spriteAt(0, 0, 8, 2).backgroundPosition).toBe("0% 0%");
    expect(spriteAt(7, 1, 8, 2).backgroundPosition).toBe("100% 100%");
    expect(spriteAt(1, 0, 5, 1).backgroundPosition).toBe("25% 0%");
    expect(spriteAt(0, 0, 1, 1).backgroundPosition).toBe("0% 0%"); // one patch, one row: nothing to slide
  });
});

describe("how many patches fit across the panel", () => {
  it("keeps each at a size you can read, and never more columns than patches", () => {
    expect(cellsAcross(5, 300)).toBe(5);
    expect(cellsAcross(32, 300)).toBe(7);
    expect(cellsAcross(8, 340)).toBe(8);
    expect(cellsAcross(3, 40)).toBe(1);
  });
});

describe("the line under the patches", () => {
  it("says how many, how big and how close, and which step while training", () => {
    expect(patchCaption(live)).toBe("8 patches, each 64 px across and 1.5× to 3.2× closer than the grid, as step 1,240 saw them. Top: the target. Bottom: what the layer made there.");
  });

  it("says it is an example before a run", () => {
    expect(patchCaption({ ...live, rows: 1, step: null, count: 1, zoom: [3.2, 3.2] })).toBe("1 patch, each 64 px across and 3.2× closer than the grid: an example of what a step looks at.");
  });

  it("says what is missing when there is nothing to cut patches from", () => {
    expect(patchCaption({ ...live, count: 0, sheet: null })).toMatch(/Add an image goal/);
  });
});

describe("the patch settings", () => {
  it("start as the engine does", () => {
    expect(TRAIN.sampling.options.map((o) => o.value)).toContain("patches");
    expect(TRAIN.patches.default).toBe(DEFAULT_TRAIN.patches);
    expect(TRAIN.patch_size.default).toBe(DEFAULT_TRAIN.patch_size);
    expect(TRAIN.patch_min.default).toBe(DEFAULT_TRAIN.patch_min);
    expect(TRAIN.patch_max.default).toBe(DEFAULT_TRAIN.patch_max);
    expect([DEFAULT_TRAIN.patches, DEFAULT_TRAIN.patch_size, DEFAULT_TRAIN.patch_min, DEFAULT_TRAIN.patch_max]).toEqual([8, 64, 0.1, 0.3]);
  });

  it("say size as a share of the canvas and resolution as pixels, so the two cannot be mixed up", () => {
    expect(TRAIN.patch_min.suffix).toBe("%");
    expect(TRAIN.patch_max.suffix).toBe("%");
    expect(TRAIN.patch_size.label).toBe("Patch resolution");
  });
});
