// What the canvas shows: the picture (every layer not marked as target), the target (only those),
// or the target laid half-transparent over the picture, to arrange one against the other.
import type { Doc } from "./protocol";

export type TargetView = "picture" | "target" | "both";

export function shownDoc(doc: Doc, view: TargetView): Doc {
  if (!doc.layers.some((layer) => layer.target)) return doc;
  if (view === "picture") return { ...doc, layers: doc.layers.filter((layer) => !layer.target) };
  if (view === "target") return { ...doc, layers: doc.layers.filter((layer) => layer.target) };
  return { ...doc, layers: doc.layers.map((layer) => (layer.target ? { ...layer, opacity: layer.opacity * 0.5 } : layer)) };
}
