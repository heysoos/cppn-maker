// Every setting the UI shows is described once, as data. These checks keep new ones consistent:
// each has a label, a help text, a default it can be reset to, and a control that fits its kind.
import { describe, expect, it } from "vitest";
import { newObjective, type Objective } from "../protocol";
import { ALL_SETTINGS } from "./registry";
import { problems, type SettingSpec } from "./spec";
import { CATEGORIES, describeObjective } from "./objectives";

describe("setting specs", () => {
  const entries = Object.entries(ALL_SETTINGS).flatMap(([group, specs]) => Object.entries(specs).map(([key, spec]) => [`${group}.${key}`, spec as SettingSpec] as const));

  it("there are some", () => expect(entries.length).toBeGreaterThan(10));

  it.each(entries)("%s is complete", (_key, spec) => expect(problems(spec)).toEqual([]));

  it("flags a spec with no help, a default out of range, or a missing option", () => {
    expect(problems({ kind: "amount", label: "X", help: "", min: 0, max: 1, default: 0.5 })).toContain("no help text");
    expect(problems({ kind: "amount", label: "X", help: "Long enough help.", min: 0, max: 1, default: 2 })).toContain("default outside its range");
    expect(problems({ kind: "amount", label: "X", help: "Long enough help.", min: 0, max: 1, default: 0.5, log: true })).toContain("a log scale needs a minimum above 0");
    expect(problems({ kind: "choice", label: "X", help: "Long enough help.", default: "c", options: [{ value: "a", label: "A" }] })).toContain("default is not one of its options");
  });
});

describe("training goals", () => {
  const cases: [Objective["kind"], Objective["source"], string, boolean][] = [
    ["image", "image", "pixels", false],
    ["image", "layers", "pixels", false],
    ["image", "vignette", "pixels", false],
    ["image", "original", "pixels", true],
    ["style", "image", "texture", false],
    ["style", "original", "texture", true],
    ["spectral", "image", "texture", false],
    ["anchor", "image", "weights", true],
  ];
  it.each(cases)("%s from %s is %s, anchored %s", (kind, source, category, anchor) => {
    const d = describeObjective(newObjective(kind, null, source));
    expect(d.category).toBe(category);
    expect(d.anchor).toBe(anchor);
    expect(d.name.length).toBeGreaterThan(2);
    expect(d.help.length).toBeGreaterThan(20);
  });

  it("names the anchors as the literature does", () => {
    expect(describeObjective(newObjective("style", null, "original")).name).toBe("Style anchor");
    expect(describeObjective(newObjective("anchor", null)).name).toBe("Weight anchor");
  });

  it("every category has a colour token and help", () => {
    for (const c of Object.values(CATEGORIES)) {
      expect(c.colour).toMatch(/^var\(--c-cat-/);
      expect(c.help.length).toBeGreaterThan(20);
    }
  });
});

describe("training settings", () => {
  it("say the mask toggle is about this layer's own mask, not the target's transparency", () => {
    const spec = ALL_SETTINGS.train?.mask_aware;
    expect(spec?.kind).toBe("flag");
    expect(spec?.label).toMatch(/layer's mask/);
    expect(spec?.help).toMatch(/No effect without a mask/);
  });
});
