// Training goals (losses), sorted by what they compare. The category gives a goal its colour on
// the objective map, its dot on the card and its row in the Add grid; "anchor" marks a goal that
// pulls toward where the layer started. A new kind of loss is one entry in KINDS, and a new kind
// of comparison one entry in CATEGORIES (plus a --c-cat-* token in themes/tokens.css).
import { newObjective, type Objective } from "../protocol";
import { amount, choice, flag } from "./spec";

export type Category = "pixels" | "texture" | "meaning" | "weights";

export const CATEGORIES: Record<Category, { label: string; colour: string; help: string }> = {
  pixels: { label: "Pixels", colour: "var(--c-cat-pixels)", help: "Compare two pictures place by place: colour or brightness (MSE), or local structure (SSIM). Where things are matters." },
  texture: { label: "Texture", colour: "var(--c-cat-texture)", help: "Compare statistics with positions thrown away: style (which image features occur together) and spectrum (how much fine and coarse detail). The layout is free." },
  meaning: { label: "Meaning", colour: "var(--c-cat-meaning)", help: "Compare what a picture shows, as an image-and-text model sees it, not how it is drawn." },
  weights: { label: "Weights", colour: "var(--c-cat-weights)", help: "Act on the network itself, not on its picture: regularisers." },
};

export const ANCHOR_HELP = "Anchors pull toward where this layer started instead of toward something new. Any kind of loss can be one.";

type Kind = Objective["kind"];
type Source = Objective["source"];

/** Each kind of loss: its category, and its name and help for each thing it can compare against. */
const KINDS: Record<Kind, { category: Category; names: Partial<Record<Source, string>> & { image: string }; help: string; anchorHelp?: string }> = {
  image: {
    category: "pixels",
    names: { image: "Image", layers: "Target layers", layer: "A layer", vignette: "Vignette", original: "Picture anchor" },
    help: "Compares this layer's picture with the target, pixel by pixel.",
    anchorHelp: "Compares this layer's picture with its own picture from before training, pixel by pixel.",
  },
  style: {
    category: "texture",
    names: { image: "Style image", layers: "Style of the target", layer: "Style of a layer", original: "Style anchor" },
    help: "A style loss: Gram matrices of VGG features (Gatys et al. 2016). Matches texture and colour, not positions.",
    anchorHelp: "A style loss (Gram matrices of VGG features, Gatys et al. 2016) against this layer's own picture from before training. Keeps texture and colour, not positions, so the layout can change.",
  },
  spectral: {
    category: "texture",
    names: { image: "Spectrum", layers: "Spectrum of the target", layer: "Spectrum of a layer", original: "Spectrum anchor" },
    help: "Matches how much fine and coarse detail there is (the Fourier spectrum), wherever it is.",
  },
  text: {
    category: "meaning",
    names: { image: "Text" },
    help: "Pulls the picture toward a description in words.",
  },
  anchor: {
    category: "weights",
    names: { image: "Weight anchor" },
    help: "Pulls every weight back toward its starting value. In the literature: L2-SP (Li et al. 2018); EWC is the same idea with a per-weight importance. Strength is how hard it pulls.",
  },
};

export type ObjectiveLook = { category: Category; colour: string; anchor: boolean; name: string; help: string };

export function describeObjective(o: Pick<Objective, "kind" | "source">): ObjectiveLook {
  const k = KINDS[o.kind];
  const anchor = o.kind === "anchor" || o.source === "original";
  return {
    category: k.category,
    colour: CATEGORIES[k.category].colour,
    anchor,
    name: k.names[o.source] ?? k.names.image,
    help: (anchor && k.anchorHelp) || k.help,
  };
}

/** An objective's own settings. */
export const OBJECTIVE = {
  weight: amount({
    label: "Weight",
    help: "How much this goal counts against the others. The bar on its card shows it.",
    min: 0.001,
    max: 1000,
    log: true,
    digits: 3,
    default: 1,
  }),
  detail: amount({
    label: "Detail",
    help: "How fine the match is. At 100% every training pixel counts. Lower values compare blurred versions of both pictures, so the target decides the layout and colours while the fine texture stays the layer's own.",
    min: 0.02,
    max: 1,
    log: true,
    digits: 2,
    default: 1,
  }),
  outside: choice({
    label: "Outside target",
    help: "The transparency this layer is trained to where the target is empty. Ignore: left free, like its colour there. Transparent: see-through. Feathered: opaque on the target, fading to see-through around its outline.",
    default: "free",
    look: "tiles",
    options: [
      { value: "free", label: "Ignore" },
      { value: "clear", label: "Transparent" },
      { value: "fade", label: "Feathered" },
    ],
  }),
  feather: amount({ label: "Feather", help: "Width of the fade, as a share of the canvas height. 0 is a hard edge.", min: 0, max: 0.5, displayScale: 100, digits: 0, suffix: "%", default: 0.1 }),
  edge: amount({
    label: "Shift edge",
    help: "Where the fade starts, measured from the target's outline. Positive keeps an opaque margin around the target; negative starts the fade inside it.",
    min: -0.2,
    max: 0.2,
    displayScale: 100,
    digits: 0,
    suffix: "%",
    default: 0,
  }),
  size: amount({ label: "Size", help: "Where the vignette has faded out: 100% touches the middle of the canvas edges.", min: 0.1, max: 1.5, displayScale: 100, digits: 0, suffix: "%", default: 0.8 }),
  softness: amount({ label: "Softness", help: "How much of the way from the middle the fade takes. 0 is a hard edge.", min: 0, max: 1, displayScale: 100, digits: 0, suffix: "%", default: 0.5 }),
  metric: choice({
    label: "Compare",
    help: "What counts as a match. Colour: every channel (MSE). Brightness: light and dark only, colours free. Structure: local patterns of light and dark (SSIM).",
    default: "mse",
    look: "tiles",
    options: [
      { value: "mse", label: "Colour" },
      { value: "luma", label: "Brightness" },
      { value: "ssim", label: "Structure" },
    ],
  }),
  match_contrast: flag({
    label: "Match the pattern, not the overall level",
    help: "Both pictures are first brought to the same average level and the same spread of light and dark, so a layer with the right shapes is not penalised for being darker or flatter than the target.",
    default: false,
  }),
  fit: choice({
    label: "Placement",
    help: "How the image sits on the canvas. Fill covers it and crops; Fit shows all of it and leaves the rest free; Stretch fills it and distorts.",
    default: "cover",
    options: [
      { value: "cover", label: "Fill" },
      { value: "contain", label: "Fit" },
      { value: "stretch", label: "Stretch" },
    ],
  }),
  beta: amount({ label: "Falloff β", help: "How fast detail thins out from coarse to fine. 2 is like a natural photo; lower is busier, higher is smoother.", min: 0, max: 4, default: 2 }),
};

/** 0..1 along the weight slider, for the bar on an objective's card. */
export function weightBar(weight: number): number {
  const { min, max } = OBJECTIVE.weight;
  return (Math.log10(Math.max(min, Math.min(max, weight))) - Math.log10(min)) / (Math.log10(max) - Math.log10(min));
}

/** One button of the Add grid: its row is its category, its column whether it is an anchor. */
export type AddItem = {
  label: string;
  category: Category;
  anchor: boolean;
  help: string;
  /** Asks for an image file first. */
  pick?: boolean;
  /** Needs the style model, or a layer with transparency: the tab warns. */
  needs?: "style" | "alpha" | "other-layer";
  make: (with_?: { asset?: string | null; layer?: string | null }) => Objective;
};

export const ADD_ITEMS: AddItem[] = [
  { label: "An image", category: "pixels", anchor: false, pick: true, help: "Match an image file, pixel by pixel.", make: (w) => newObjective("image", w?.asset ?? null) },
  { label: "Target layers", category: "pixels", anchor: false, help: "Match the layers marked as target, as arranged on the canvas.", make: () => newObjective("image", null, "layers") },
  {
    label: "A layer",
    category: "pixels",
    anchor: false,
    needs: "other-layer",
    help: "Match one other layer as it looks now, whether or not it is showing. Use the R G B A switches to give it only some of this layer's outputs.",
    make: (w) => ({ ...newObjective("image", null, "layer"), layer: w?.layer ?? null }),
  },
  { label: "A vignette", category: "pixels", anchor: false, needs: "alpha", help: "Train this layer's transparency to fade out toward the edges of the canvas.", make: () => ({ ...newObjective("image", null, "vignette"), channels: "a" }) },
  { label: "Its picture", category: "pixels", anchor: true, help: "Hold every pixel of this layer's picture from before training in place.", make: () => newObjective("image", null, "original") },
  { label: "A style image", category: "texture", anchor: false, pick: true, needs: "style", help: "Take on the texture and colours of an image file, wherever they fall.", make: (w) => newObjective("style", w?.asset ?? null) },
  { label: "A spectrum", category: "texture", anchor: false, help: "Match how much fine and coarse detail there is, wherever it is.", make: () => newObjective("spectral", null) },
  // 0.3: 0.03 is a light touch, 3 barely lets the picture change
  { label: "Its look", category: "texture", anchor: true, needs: "style", help: "Keep the texture of this layer's picture from before training while the layout changes.", make: () => ({ ...newObjective("style", null, "original"), weight: 0.3 }) },
  { label: "Its weights", category: "weights", anchor: true, help: "Hold the network near its starting weights: the further they move, the more it costs.", make: () => ({ ...newObjective("anchor", null), weight: 10 }) },
];
