// Where a layer's mask can come from: nothing, an image, this layer's own picture, or another layer.
import type { Layer } from "../protocol";

/** "" no mask, "image" an image, or the id of the layer the mask is read from. */
export function maskSource(layer: Layer): string {
  const mask = layer.mask;
  return !mask ? "" : mask.layer ? mask.layer : "image";
}

export function maskSources(layer: Layer, layers: Layer[]): { value: string; label: string }[] {
  const from = layer.mask?.layer;
  return [
    { value: "", label: "Nothing" },
    { value: "image", label: maskSource(layer) === "image" ? "An image" : "An image…" },
    { value: layer.id, label: "This layer" },
    ...layers
      .filter((l) => l.id !== layer.id)
      .map((l) => ({ value: l.id, label: l.name }))
      .reverse(),
    ...(from && !layers.some((l) => l.id === from) ? [{ value: from, label: "A layer that is gone" }] : []),
  ];
}
