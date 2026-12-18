import { describe, expect, it } from "vitest";
import { chosenOf, stepRail } from "./rail";

const NET = ["Presets", "Inputs", "Output", "Architecture", "Weights"];

describe("the section rail", () => {
  it("keeps what was chosen", () => {
    expect(chosenOf({ network: "Weights" }, "network", NET, "Inputs")).toBe("Weights");
  });
  it("falls back when the saved one is gone", () => {
    expect(chosenOf({ network: "Latent" }, "network", NET, "Inputs")).toBe("Inputs");
    expect(chosenOf({}, "train", ["Objectives"], "Objectives")).toBe("Objectives");
    expect(chosenOf({ network: 7 as unknown as string }, "network", NET, "Inputs")).toBe("Inputs");
  });
  it("steps with wrap", () => {
    expect(stepRail(NET, "Weights", 1)).toBe("Presets");
    expect(stepRail(NET, "Presets", -1)).toBe("Weights");
    expect(stepRail(NET, "Inputs", 1)).toBe("Output");
  });
});
