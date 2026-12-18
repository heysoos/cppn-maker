// A start-weights tile stays busy until the canvas shows the layer drawn the new way.
import { describe, expect, it } from "vitest";
import { redrawn } from "./busy";

describe("a busy tile", () => {
  const busy = { layer: "a", since: "k1" };
  it("settles on the first picture of the layer's new key", () => {
    expect(redrawn(busy, { layer: "a", key: "k2" }, "k2")).toBe(true);
  });
  it("waits through pictures of the old key, of other layers, or of a key already passed", () => {
    expect(redrawn(busy, { layer: "a", key: "k1" }, "k1")).toBe(false);
    expect(redrawn(busy, { layer: "b", key: "k2" }, "k2")).toBe(false);
    expect(redrawn(busy, { layer: "a", key: "k2" }, "k3")).toBe(false);
  });
});
