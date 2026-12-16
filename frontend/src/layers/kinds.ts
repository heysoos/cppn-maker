// What a layer is made of. A layer of pixels is painted with the brush; the live layers (CPPN,
// fill, an imported image) are changed only through their settings, until they are rasterized.
import type { Layer } from "../protocol";

export function hasPixels(layer: Layer): boolean {
  return layer.kind === "image" && !!layer.paint;
}

/** What a brush stroke would change: the mask, the layer's pixels, or nothing yet ("locked"):
 * pixels asked of a live layer, which first has to be rasterized or get a layer above it. */
export function brushTarget(layer: Layer, on: "mask" | "layer"): "mask" | "layer" | "locked" {
  if (on === "mask") return "mask";
  return hasPixels(layer) ? "layer" : "locked";
}

/** What the brush paints when it is picked (B, or the tool button): a live layer's mask, since it
 * has no pixels; otherwise what it painted last. */
export function brushOnPick(layer: Layer | null, on: "mask" | "layer"): "mask" | "layer" {
  return layer && on === "layer" && !hasPixels(layer) ? "mask" : on;
}
