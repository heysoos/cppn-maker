import { describe, expect, it } from "vitest";
import type { EffectSpec } from "../protocol";
import { problems } from "../settings/spec";
import { settingsFor } from "./catalogue";

const blur: EffectSpec = {
  kind: "blur",
  label: "Blur",
  group: "Blur",
  help: "Softens the picture.",
  training: "exact",
  training_note: "",
  local: false,
  picture: "split",
  reach: { param: "radius", factor: 3 },
  params: [{ name: "radius", kind: "amount", label: "Radius", help: "How far the blur spreads.", default: 0.01, min: 0, max: 0.1, choices: [], unit: "size" }],
  passes: ["a", "b"],
  icon: "<svg/>",
  example: false,
};

describe("settingsFor", () => {
  it("turns blur's radius into one amount setting", () => {
    const s = settingsFor(blur);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: "amount", label: "Radius", min: 0, max: 0.1, default: 0.01 });
    expect(problems(s[0])).toEqual([]);
  });
});
