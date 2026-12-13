// What the canvas shows: the picture (every layer not marked as target), the target (only those),
// or the target laid half-transparent over the picture, to arrange one against the other.
import type { Doc, Layer } from "./protocol";

export type TargetView = "picture" | "target" | "both";

/** Each base layer with the layers above it that are clipped to it (`clip`), bottom first. */
export function layerGroups(layers: Layer[]): { base: Layer; clipped: Layer[] }[] {
  const out: { base: Layer; clipped: Layer[] }[] = [];
  let i = 0;
  while (i < layers.length) {
    let j = i + 1;
    while (j < layers.length && layers[j].clip) j++;
    out.push({ base: layers[i], clipped: layers.slice(i + 1, j) }); // a clipped layer with nothing below is its own base
    i = j;
  }
  return out;
}

/** A clipping group belongs to the picture or the target as its base does. */
export function shownDoc(doc: Doc, view: TargetView): Doc {
  if (!doc.layers.some((layer) => layer.target)) return doc;
  const groups = layerGroups(doc.layers);
  const flat = (kept: typeof groups) => kept.flatMap((g) => [g.base, ...g.clipped]);
  if (view === "picture") return { ...doc, layers: flat(groups.filter((g) => !g.base.target)) };
  if (view === "target") return { ...doc, layers: flat(groups.filter((g) => g.base.target)) };
  const half = (layer: Layer) => ({ ...layer, opacity: layer.opacity * 0.5 });
  return { ...doc, layers: flat(groups.map((g) => (g.base.target ? { base: half(g.base), clipped: g.clipped.map(half) } : g))) };
}
