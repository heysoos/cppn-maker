// Solo: the canvas shows one layer by itself. It is a way of looking, not an edit: the document,
// what is exported and what is trained toward stay as they are.
import type { Doc, Layer } from "./protocol";

/** The soloed layer, if it is still in the document. */
export function soloLayer(doc: Doc, solo: string | null): Layer | null {
  return (solo && doc.layers.find((layer) => layer.id === solo)) || null;
}

/** What the canvas shows: only the soloed layer, as it looks by itself. It is shown even when it
 * is hidden, a target, or clipped to another layer. */
export function soloDoc(doc: Doc, solo: string | null): Doc {
  const layer = soloLayer(doc, solo);
  return layer ? { ...doc, layers: [{ ...layer, visible: true, target: false, clip: false }] } : doc;
}

/** Solo this layer; asked of the layer that is already soloed, show everything again. */
export function toggleSolo(current: string | null, id: string): string | null {
  return current === id ? null : id;
}
