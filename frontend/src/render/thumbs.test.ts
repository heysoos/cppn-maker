import { describe, expect, it } from "vitest";
import { thumbAsk } from "./thumbs";

describe("thumbnail requests", () => {
  it("never share a request number, even between the layer list and the Layer tab", () => {
    const reqs = new Set([thumbAsk("a", "list").req, thumbAsk("a", "before-after").req, thumbAsk("b", "list").req]);
    expect(reqs.size).toBe(3);
  });

  it("name the view that asked, so the engine answers each view", () => {
    expect(thumbAsk("a", "list").slot).not.toBe(thumbAsk("a", "train").slot);
  });

  it("take only their own layer's frame", () => {
    const ask = thumbAsk("a", "list");
    expect(ask.takes({ layer: "a", req: ask.req })).toBe(true);
    expect(ask.takes({ layer: "b", req: ask.req })).toBe(false);
    expect(ask.takes({ layer: "a", req: ask.req + 1 })).toBe(false);
  });
});
