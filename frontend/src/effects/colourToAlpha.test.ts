import { describe, expect, it } from "vitest";
import { alphaAt, colourAt } from "./colourToAlpha";

describe("colour to alpha chart", () => {
  it("is gone inside the range and back past range + falloff", () => {
    expect(alphaAt(0.05, 0.1, 0.3)).toBe(0);
    expect(alphaAt(0.1, 0.1, 0.3)).toBe(0);
    expect(alphaAt(0.4, 0.1, 0.3)).toBe(1);
    expect(alphaAt(0.9, 0.1, 0.3)).toBe(1);
  });
  it("follows a smoothstep through the falloff, like the engine", () => {
    expect(alphaAt(0.25, 0.1, 0.3)).toBeCloseTo(0.5, 6);
    const x = 0.25;
    expect(alphaAt(0.1 + 0.3 * x, 0.1, 0.3)).toBeCloseTo(x * x * (3 - 2 * x), 6);
  });
  it("steps hard with no falloff", () => {
    expect(alphaAt(0.19, 0.2, 0)).toBe(0);
    expect(alphaAt(0.2, 0.2, 0)).toBe(1);
  });
  it("moves each channel away from the colour by the distance", () => {
    expect(colourAt("#ffffff", 0)).toEqual([255, 255, 255]);
    expect(colourAt("#ffffff", 0.5)).toEqual([128, 128, 128]);
    expect(colourAt("#000000", 1)).toEqual([255, 255, 255]);
    expect(colourAt("#ff0000", 0.2)).toEqual([204, 51, 51]);
  });
});
