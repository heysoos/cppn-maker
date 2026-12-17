// The latent values each layer last trained with (training does not change them, but the user
// may afterwards): the constellation shows them faintly and can snap back to them. Noted in the
// UI when a run starts; kept for the session.
import { useSyncExternalStore } from "react";
import { useApp } from "../state/store";

type LayerLike = { id: string; kind: string; z?: number[] };

/** `noted` with the training layer's values noted if a run has just started on it (it was not
 * the training layer before). The same map when nothing changes. */
export function noteTraining(noted: Map<string, number[]>, before: string | null, now: string | null, layers: readonly LayerLike[]): Map<string, number[]> {
  if (!now || now === before) return noted;
  const layer = layers.find((l) => l.id === now);
  if (!layer?.z) return noted;
  return new Map(noted).set(now, layer.z.slice());
}

let noted = new Map<string, number[]>();
const listeners = new Set<() => void>();
let watching = false;

function watch() {
  if (watching) return;
  watching = true;
  let before: string | null = useApp.getState().training?.layer ?? null;
  noted = noteTraining(noted, null, before, (useApp.getState().doc?.layers ?? []) as LayerLike[]);
  useApp.subscribe((s) => {
    const now = s.training?.layer ?? null;
    const next = noteTraining(noted, before, now, (s.doc?.layers ?? []) as LayerLike[]);
    before = now;
    if (next !== noted) {
      noted = next;
      listeners.forEach((f) => f());
    }
  });
}

/** The values layer `id` last trained with this session, or null. */
export function useTrainedLatent(id: string): number[] | null {
  watch();
  return useSyncExternalStore(
    (f) => (listeners.add(f), () => listeners.delete(f)),
    () => noted.get(id) ?? null,
  );
}
