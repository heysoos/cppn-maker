import { describe, expect, it } from "vitest";
import { Paced, PictureTargets } from "./livePictures";

describe("PictureTargets", () => {
  it("a canvas shows only the picture it was last given", () => {
    const t = new PictureTargets<string>();
    t.attach("preview", "classic");
    t.attach("tile-normal", "normal");
    t.attach("preview", "normal"); // the user picked Normal: the preview moves over
    expect(t.targets("classic")).toEqual([]);
    expect(t.targets("normal").sort()).toEqual(["preview", "tile-normal"]);
  });

  it("forgets canvases that are gone", () => {
    const alive = new Set(["a"]);
    const t = new PictureTargets<string>((el) => alive.has(el));
    t.attach("a", "x");
    t.attach("b", "x");
    expect(t.targets("x")).toEqual(["a"]);
  });
});

describe("Paced", () => {
  it("keeps one request out at a time and sends only the newest waiting one", () => {
    const sent: number[] = [];
    const p = new Paced<number>((n) => sent.push(n));
    p.ask(1);
    p.ask(2);
    p.ask(3);
    expect(sent).toEqual([1]);
    p.done();
    expect(sent).toEqual([1, 3]);
    p.done();
    p.ask(4);
    expect(sent).toEqual([1, 3, 4]);
  });
});
