// Training goals (losses), sorted by what they compare. The category gives a goal its colour on
// the objective map, its dot on the card and its row in the Add grid; "anchor" marks a goal that
// pulls toward where the layer started. A new kind of loss is one entry in KINDS, and a new kind
// of comparison one entry in CATEGORIES (plus a --c-cat-* token in themes/tokens.css).
import type { Objective } from "../protocol";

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
