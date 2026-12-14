import { describe, expect, it } from "vitest";
import { coarseSize, trainingGrid } from "./coarse";

describe("the Detail picture", () => {
  it("uses the training grid the engine uses", () => {
    expect(trainingGrid(256, 2)).toEqual({ w: 256, h: 128 });
    expect(trainingGrid(256, 0.5)).toEqual({ w: 128, h: 256 });
    expect(trainingGrid(256, 0.01)).toEqual({ w: 8, h: 256 });
  });

  it("is shrunk as the engine coarsens: detail of each side, at least 2", () => {
    expect(coarseSize(256, 1, 1)).toEqual({ w: 256, h: 256 });
    expect(coarseSize(256, 2, 0.1)).toEqual({ w: 26, h: 13 });
    expect(coarseSize(256, 1, 0.001)).toEqual({ w: 2, h: 2 });
  });
});
