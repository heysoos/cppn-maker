// Small pictures redraw only when what they show changed, at most once a frame each.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ColorAdjust, Effect } from "../protocol";
import { drawOwnLook, lookKey, type Look, type RawPicture } from "./ownLook";

const plain: ColorAdjust = { exposure: 0, contrast: 0, saturation: 0, hue: 0, invert: false, curves: {} };
const fx = (id: string, radius = 0.02, enabled = true): Effect => ({ id, kind: "blur", enabled, params: { radius } });
const look = (effects: Effect[], tx = 0, adjust = plain): Look => ({ adjust, effects, effects_on: true, transform: { tx, ty: 0, scale: 1, rotation: 0 } });

describe("a step picture's key", () => {
  const before = look([fx("a"), fx("b"), fx("c")]);
  const after = look([fx("a"), fx("b"), fx("c", 0.05)]); // the third step's setting changed

  it("does not change for the steps before the edited one", () => {
    expect(lookKey(after, 0)).toBe(lookKey(before, 0));
    expect(lookKey(after, 2)).toBe(lookKey(before, 2));
  });

  it("changes for the edited step and the whole stack", () => {
    expect(lookKey(after, 3)).not.toBe(lookKey(before, 3));
    expect(lookKey(after)).not.toBe(lookKey(before));
  });

  it("changes with the colour settings, which come before every step", () => {
    expect(lookKey(look(before.effects, 0, { ...plain, invert: true }), 0)).not.toBe(lookKey(before, 0));
  });

  it("follows the placement only when the picture does not carry its own", () => {
    const moved = look(before.effects, 0.5);
    expect(lookKey(moved, Infinity, true)).toBe(lookKey(before, Infinity, true));
    expect(lookKey(moved)).not.toBe(lookKey(before));
  });

  it("switching a step off changes the pictures after it, not before", () => {
    const off = look([fx("a"), fx("b", 0.02, false), fx("c")]);
    expect(lookKey(off, 1)).toBe(lookKey(before, 1));
    expect(lookKey(off, 2)).not.toBe(lookKey(before, 2));
  });
});

describe("drawOwnLook", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("draws each picture at most once a frame, with the latest look", () => {
    const frames: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    vi.stubGlobal("ImageData", class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} });
    const drawn: Uint8ClampedArray[] = [];
    const canvas = { width: 0, height: 0, getContext: () => ({ putImageData: (img: { data: Uint8ClampedArray }) => drawn.push(img.data) }) } as unknown as HTMLCanvasElement;
    const raw: RawPicture = { pixels: new Uint8ClampedArray([200, 100, 0, 255]), width: 1, height: 1 };
    drawOwnLook(canvas, raw, look([]));
    drawOwnLook(canvas, raw, look([], 0, { ...plain, exposure: -1 }));
    drawOwnLook(canvas, raw, look([], 0, { ...plain, invert: true }));
    expect(drawn).toEqual([]);
    expect(frames.length).toBe(1);
    frames.shift()!();
    expect(drawn.length).toBe(1);
    expect([...drawn[0]]).toEqual([55, 155, 255, 255]); // the last look asked for
  });
});
