import { describe, expect, it } from "vitest";
import { lockedNames, presetRecipe } from "./presets";
import type { CPPNLayer, Preset } from "./protocol";

const layer = {
  id: "L",
  z: [0.1, 0.2, 0.3],
  net: {
    widths: [40, 20, 10],
    activation: "tanh",
    activations: ["sin", "cos", "abs"],
    first_omega0: 30,
    hidden_omega0: 30,
    fourier: true,
    fourier_dim: 64,
    fourier_scale: 3,
    inputs: ["x", "sin(4*y)", "r", "a"],
    normalize_inputs: true,
    image_inputs: [],
    coord_scale: 7,
    z_dim: 3,
    z_scale: 2,
    output: "hsv",
    alpha: true,
    gradient: [[0, "#112233"], [1, "#ffffff"]],
    gradient_loop: true,
    gradient_space: "oklab",
    seed: 5,
  },
} as unknown as CPPNLayer;

const shape: Preset = { name: "tiny", builtin: true, net: { widths: [512, 64, 3] } };
const site: Preset = {
  name: "Roses",
  builtin: true,
  weights: true,
  z: [1, 2, 3, 4],
  net: { widths: [13, 256], activations: ["tanh", "sin"], inputs: ["x", "y", "r"], normalize_inputs: false, coord_scale: 3, z_dim: 4 },
};
const locks = (...names: string[]) => (name: string) => names.includes(name);

describe("presetRecipe", () => {
  it("resets everything a preset does not mention to the defaults", () => {
    const { props, z } = presetRecipe(shape, layer, locks());
    expect(props).toMatchObject({
      widths: [512, 64, 3],
      activations: [],
      inputs: ["x", "y", "r"],
      normalize_inputs: false,
      coord_scale: 2,
      output: "rgb",
      alpha: false,
      gradient_loop: false,
      gradient_space: "rgb",
      fourier: false,
      z_dim: 16,
      z_scale: 1,
    });
    expect(z).toBeUndefined(); // a shape preset has no latent of its own: the layer's stays
    expect(props).not.toHaveProperty("seed");
    expect(props).not.toHaveProperty("image_inputs");
  });

  it("brings a preset's own latent along", () => {
    const { props, z } = presetRecipe(site, layer, locks());
    expect(z).toEqual([1, 2, 3, 4]);
    expect(props).toMatchObject({ widths: [13, 256], activations: ["tanh", "sin"], coord_scale: 3, z_dim: 4 });
  });

  it("keeps a locked zoom", () => {
    expect(presetRecipe(site, layer, locks("zoom")).props.coord_scale).toBe(7);
  });

  it("keeps all inputs when the input list is locked", () => {
    const { props } = presetRecipe(site, layer, locks("inputs"));
    expect(props.inputs).toEqual(["x", "sin(4*y)", "r", "a"]);
    expect(props.normalize_inputs).toBe(true);
  });

  it("keeps single locked inputs in their place", () => {
    expect(presetRecipe(site, layer, locks("input1")).props.inputs).toEqual(["x", "sin(4*y)", "r"]);
    expect(presetRecipe(site, layer, locks("input3")).props.inputs).toEqual(["x", "y", "r", "a"]);
  });

  it("keeps a locked shape, or single locked layers", () => {
    expect(presetRecipe(site, layer, locks("shape")).props).toMatchObject({ widths: [40, 20, 10], activations: ["sin", "cos", "abs"] });
    expect(presetRecipe(site, layer, locks("w1", "w2")).props.widths).toEqual([13, 20]);
  });

  it("keeps a locked latent and colour output", () => {
    const { props, z } = presetRecipe(site, layer, locks("latent", "output"));
    expect(z).toBeUndefined();
    expect(props).toMatchObject({ z_dim: 3, z_scale: 2, output: "hsv", alpha: true, gradient_loop: true, gradient_space: "oklab", gradient: [[0, "#112233"], [1, "#ffffff"]] });
  });
});

describe("lockedNames", () => {
  it("lists this layer's locks only", () => {
    expect(lockedNames("L", { "L/zoom": true, "L/input1": true, "other/zoom": true })).toEqual(["zoom", "input1"]);
  });
});
