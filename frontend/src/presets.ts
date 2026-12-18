// What choosing a preset does. A preset is a whole recipe: whatever it does not mention goes back
// to the defaults (inputs x, y, r; RGB; zoom 2 …), so presets always take priority over what was
// set before. The one exception is what the user locked, which stays and is merged in here, for
// the thumbnails and for the click alike.
import type { Command, CPPNLayer, Preset } from "./protocol";

export type NetProps = Extract<Command, { op: "set_net" }>["props"];
export type PresetRecipe = { name: string; props: NetProps; z?: number[] };

/** Every setting a preset decides, at its default. */
export const PRESET_BASE = {
  activation: "tanh",
  activations: [] as string[],
  first_omega0: 30,
  hidden_omega0: 30,
  fourier: false,
  fourier_dim: 128,
  fourier_scale: 3,
  fourier_mode: "classic",
  inputs: ["x", "y", "r"],
  normalize_inputs: false,
  coord_scale: 2,
  z_dim: 16,
  z_scale: 1,
  output: "rgb",
  alpha: false,
  gradient_loop: false,
  gradient_space: "rgb",
  gradient: [[0, "#000000"], [1, "#ffffff"]], // theme-ok: the document's default gradient, not a UI colour
} as const;

/** The lock names of one layer, e.g. "zoom", "input1", "shape". */
export function lockedNames(layerId: string, locks: Record<string, true>): string[] {
  const prefix = `${layerId}/`;
  return Object.keys(locks)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
}

export function presetRecipe(preset: Preset, layer: CPPNLayer, locked: (name: string) => boolean): PresetRecipe {
  const net = layer.net;
  const props = structuredClone({ ...PRESET_BASE, ...preset.net }) as Required<Omit<NetProps, "image_inputs">>;
  let z = preset.z;

  if (locked("zoom")) props.coord_scale = net.coord_scale;
  if (locked("inputs")) {
    props.inputs = [...net.inputs];
    props.normalize_inputs = net.normalize_inputs;
  } else {
    net.inputs.forEach((source, i) => {
      if (!locked(`input${i}`)) return;
      if (i < props.inputs.length) props.inputs[i] = source;
      else props.inputs.push(source);
    });
  }
  if (locked("shape")) {
    props.widths = [...net.widths];
    props.activations = [...(net.activations ?? [])];
  } else {
    props.widths = props.widths.map((width, i) => (locked(`w${i}`) && i < net.widths.length ? net.widths[i] : width));
  }
  if (locked("latent")) {
    props.z_dim = net.z_dim;
    props.z_scale = net.z_scale;
    z = undefined;
  }
  if (locked("output")) {
    props.output = net.output;
    props.alpha = net.alpha;
    props.gradient_loop = net.gradient_loop;
    props.gradient_space = net.gradient_space;
    props.gradient = structuredClone(net.gradient);
  }
  return z ? { name: preset.name, props, z: [...z] } : { name: preset.name, props };
}

/** Whether the layer is set up exactly as this recipe would leave it. */
export function recipeMatches(recipe: PresetRecipe, layer: CPPNLayer): boolean {
  return Object.entries(recipe.props).every(([key, value]) => JSON.stringify(value) === JSON.stringify((layer.net as Record<string, unknown>)[key] ?? (key === "activations" ? [] : undefined)));
}
