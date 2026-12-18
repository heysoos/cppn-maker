import { describe, expect, it } from "vitest";
import fixture from "../../../tests/fixtures/text_layout_cases.json";
import { kernOf, layout, type LayoutOptions, type Metrics } from "./layout";

const metrics = fixture.metrics as unknown as Metrics;

function close(got: unknown, want: unknown, path = ""): void {
  if (typeof want === "number") {
    expect(typeof got, path).toBe("number");
    expect(got as number, path).toBeCloseTo(want, 9);
  } else if (Array.isArray(want)) {
    expect(Array.isArray(got), path).toBe(true);
    expect((got as unknown[]).length, path).toBe(want.length);
    want.forEach((w, i) => close((got as unknown[])[i], w, `${path}[${i}]`));
  } else if (want && typeof want === "object") {
    for (const [key, w] of Object.entries(want)) close((got as Record<string, unknown>)[key], w, `${path}.${key}`);
  } else {
    expect(got, path).toEqual(want);
  }
}

describe("text layout", () => {
  for (const c of fixture.cases) {
    it(`matches the engine: ${JSON.stringify(c.text).slice(0, 30)}`, () => {
      close(layout(c.text, metrics, fixture.dpi, c.opts as LayoutOptions), c.expected);
    });
  }

  it("adds kerning from every lookup, the first subtable deciding", () => {
    expect(kernOf(metrics, "A", "V")).toBe(-80);
    expect(kernOf(metrics, "T", "o")).toBe(-120 - 10);
    expect(kernOf(metrics, "V", "a")).toBe(-60);
    expect(kernOf(metrics, "a", "b")).toBe(0);
  });
});
