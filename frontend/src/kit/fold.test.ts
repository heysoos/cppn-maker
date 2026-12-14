import { describe, expect, it } from "vitest";
import { isOpen, withFold } from "./fold";

describe("folding a section", () => {
  it("is open until folded, unless it starts folded", () => {
    expect(isOpen({}, "Presets")).toBe(true);
    expect(isOpen({}, "Sampling", true)).toBe(false);
  });
  it("remembers what the user chose over how it starts", () => {
    const folds = withFold({}, "Presets", false);
    expect(isOpen(folds, "Presets")).toBe(false);
    expect(isOpen(withFold(folds, "Sampling", true), "Sampling", true)).toBe(true);
    expect(isOpen(folds, "Inputs")).toBe(true);
  });
});
