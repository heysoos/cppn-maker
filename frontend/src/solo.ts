// Solo: the canvas shows only some layers, by themselves. Each layer row has a solo dot. It is a
// way of looking, not an edit: the document, what is exported and what is trained toward stay as
// they are.
import type { Doc } from "./protocol";
import { layerGroups } from "./targetView";

/** Whether any soloed layer is still in the document. */
export function isSoloing(doc: Doc, solo: readonly string[]): boolean {
  return solo.length > 0 && doc.layers.some((layer) => solo.includes(layer.id));
}

/** What the canvas shows: only the soloed layers, each as it looks by itself. They are shown even
 * when hidden or a target; a clip stays only when the layer it clips to is soloed too. */
export function soloDoc(doc: Doc, solo: readonly string[]): Doc {
  if (!isSoloing(doc, solo)) return doc;
  const layers = layerGroups(doc.layers).flatMap(({ base, clipped }) => {
    const baseIn = solo.includes(base.id);
    return [base, ...clipped]
      .filter((layer) => solo.includes(layer.id))
      .map((layer) => ({ ...layer, visible: true, target: false, clip: layer !== base && baseIn && layer.clip }));
  });
  return { ...doc, layers };
}

/** Add a layer to the solo, or take it away. */
export function toggleSolo(current: readonly string[], id: string): string[] {
  return current.includes(id) ? current.filter((each) => each !== id) : [...current, id];
}

/** What an effect's eyedropper reads: its layer by itself, plain (full opacity, no mask or blend),
 *  with that effect and every one after it switched off, so the colour picked is the one it sees. */
export function beforeEffect(doc: Doc, at: { layer: string; effect: string }): Doc {
  const layer = doc.layers.find((l) => l.id === at.layer);
  if (!layer) return doc;
  const from = layer.effects.findIndex((e) => e.id === at.effect);
  const effects = layer.effects.map((e, i) => (from >= 0 && i >= from ? { ...e, enabled: false } : e));
  return { ...doc, layers: [{ ...layer, effects, visible: true, target: false, clip: false, opacity: 1, blend: "normal", mask: null }] };
}
