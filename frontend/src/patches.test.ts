import { describe, expect, it } from "vitest";
import { cellsAcross, fromDoc, patchCaption, shapeFrom, spriteAt, type Patches } from "./patches";
import { DEFAULT_TRAIN } from "./protocol";
import { TRAIN } from "./settings/train";

const live: Patches = { count: 8, drawn: 0, size: 64, rows: 2, step: 1240, zoom: [1.52, 3.214], boxes: [], sheet: "data:image/png;base64,AAAA" };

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

describe("a patch drawn on the picture", () => {
  const aspect = 1.5; // the picture spans x -1.5..1.5, y -1 (top)..1

  it("turns the pointer's trail into document points, and back", () => {
    const shape = shapeFrom([[0, 0], [1, 0], [1, 1], [0, 1]], aspect)!;
    expect(shape).toEqual([[-1.5, -1], [1.5, -1], [1.5, 1], [-1.5, 1]]);
    expect(fromDoc(shape, aspect)).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
  });

  it("drops a trail too small to be a shape", () => {
    expect(shapeFrom([[0.5, 0.5], [0.6, 0.5]], aspect)).toBeNull(); // two points
    expect(shapeFrom([[0.5, 0.5], [0.6, 0.5], [0.7, 0.5]], aspect)).toBeNull(); // a line: no height
    expect(shapeFrom([[0.5, 0.5], [0.5004, 0.5], [0.5, 0.5004]], aspect)).toBeNull(); // a dot
  });

  it("keeps at most a couple of hundred points, the first and the last among them", () => {
    const trail = Array.from({ length: 2000 }, (_, i) => [0.5 + 0.3 * Math.cos(i / 300), 0.5 + 0.3 * Math.sin(i / 300)] as [number, number]);
    const shape = shapeFrom(trail, aspect)!;
    expect(shape.length).toBeLessThanOrEqual(200);
    expect(shape.length).toBeGreaterThan(20);
    expect(shape[0]).toEqual(shapeFrom([trail[0], trail[1], trail[2]].concat([[0.9, 0.9]]), aspect)![0]);
  });

  it("rounds points so the project stays small, and keeps them inside the picture", () => {
    const shape = shapeFrom([[-0.2, 0.123456], [1.3, 0.1], [0.5, 0.9]], aspect)!;
    for (const [x, y] of shape) {
      expect(Math.abs(x)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(y)).toBeLessThanOrEqual(1);
      expect(String(x).replace(/^-?\d+\.?/, "").length).toBeLessThanOrEqual(4);
    }
  });
});

describe("training settings for drawn patches", () => {
  it("start with none and the whole canvas on", () => {
    expect(DEFAULT_TRAIN.drawn_patches).toEqual([]);
    expect(DEFAULT_TRAIN.whole_canvas).toBe(true);
    expect(TRAIN.whole_canvas.default).toBe(true);
  });
});
