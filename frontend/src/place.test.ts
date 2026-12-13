import { describe, expect, it } from "vitest";
import { placeMenu } from "./place";

const win = { width: 1000, height: 700 };
const menu = { width: 220, height: 150 };

describe("placeMenu", () => {
  it("opens down and to the right of the pointer when there is room", () => {
    expect(placeMenu({ x: 300, y: 200 }, menu, win)).toEqual({ x: 300, y: 200 });
  });
  it("opens to the left of the pointer when the right edge is too close", () => {
    expect(placeMenu({ x: 950, y: 200 }, menu, win)).toEqual({ x: 730, y: 200 });
  });
  it("opens upward when the bottom edge is too close", () => {
    expect(placeMenu({ x: 300, y: 650 }, menu, win)).toEqual({ x: 300, y: 500 });
  });
  it("never leaves the window, even when it fits on neither side", () => {
    const at = placeMenu({ x: 100, y: 60 }, { width: 220, height: 150 }, { width: 240, height: 160 });
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.x + 220).toBeLessThanOrEqual(240);
    expect(at.y).toBeGreaterThanOrEqual(0);
    expect(at.y + 150).toBeLessThanOrEqual(160);
  });
});
