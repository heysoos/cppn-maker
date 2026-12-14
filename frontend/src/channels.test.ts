import { describe, expect, it } from "vitest";
import { channelChoices } from "./channels";

describe("the Trains chips", () => {
  it("carry each output's own colour", () => {
    const c = channelChoices(true);
    expect(c.map((o) => o.value)).toEqual(["r", "g", "b", "a"]);
    expect(c.map((o) => o.swatch)).toEqual(["var(--c-chan-r)", "var(--c-chan-g)", "var(--c-chan-b)", "var(--c-chan-a)"]);
    expect(c.some((o) => o.dim)).toBe(false);
  });

  it("dim transparency on a layer without it, and say why", () => {
    const a = channelChoices(false).find((o) => o.value === "a")!;
    expect(a.dim).toBe(true);
    expect(a.help).toMatch(/RGBA/);
  });
});
