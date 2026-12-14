import { describe, expect, it } from "vitest";
import { mapChannels, wireWidth } from "./objMap";

describe("objective map", () => {
  it("wires a picture goal to the channels it trains, a weight anchor to the weights", () => {
    expect(mapChannels({ kind: "image", channels: "rg" }, true)).toEqual(["r", "g"]);
    expect(mapChannels({ kind: "image", channels: "" }, true)).toEqual(["r", "g", "b", "a"]);
    expect(mapChannels({ kind: "image", channels: "" }, false)).toEqual(["r", "g", "b"]);
    expect(mapChannels({ kind: "style", channels: "" }, true)).toEqual(["r", "g", "b"]);
    expect(mapChannels({ kind: "anchor", channels: "" }, true)).toEqual(["w"]);
  });

  it("draws heavier goals with thicker wires", () => {
    expect(wireWidth(10)).toBeGreaterThan(wireWidth(1));
    expect(wireWidth(0)).toBe(1);
  });
});
