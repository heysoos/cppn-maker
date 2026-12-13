// What the canvas shows: the picture (every layer not marked as target), the target (only those),
// or the target laid half-transparent over the picture, to arrange one against the other.
import type { Doc, Layer } from "./protocol";

export type TargetView = "picture" | "target" | "both";

/** Each drawn layer with the layers above it that are its mask (`mask_below`), bottom first. */
export function layerGroups(layers: Layer[]): { base: Layer; masks: Layer[] }[] {
  const out: { base: Layer; masks: Layer[] }[] = [];
  let i = 0;
  while (i < layers.length) {
    let j = i + 1;
    while (j < layers.length && layers[j].mask_below) j++;
    if (!layers[i].mask_below) out.push({ base: layers[i], masks: layers.slice(i + 1, j) }); // a mask with nothing below masks nothing
    i = j;
  }
  return out;
}

export function shownDoc(doc: Doc, view: TargetView): Doc {
  if (!doc.layers.some((layer) => layer.target)) return doc;
  const groups = layerGroups(doc.layers);
  const flat = (kept: typeof groups) => kept.flatMap((g) => [g.base, ...g.masks]);
  if (view === "picture") return { ...doc, layers: flat(groups.filter((g) => !g.base.target)) };
  if (view === "target") return { ...doc, layers: flat(groups.filter((g) => g.base.target)) };
  return { ...doc, layers: flat(groups.map((g) => (g.base.target ? { ...g, base: { ...g.base, opacity: g.base.opacity * 0.5 } } : g))) };
}
