// Which sections are folded. Every Section folds from its heading; what the user chose is kept
// between runs (localStorage), keyed by the section's title.
import { useSyncExternalStore } from "react";

type Folds = Record<string, boolean>;
const KEY = "cppn:folds";

/** Open unless the user folded it, or it starts folded and the user never opened it. */
export const isOpen = (folds: Folds, title: string, startFolded = false) => folds[title] ?? !startFolded;
export const withFold = (folds: Folds, title: string, open: boolean): Folds => ({ ...folds, [title]: open });

let folds: Folds = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
})();
const listeners = new Set<() => void>();

/** Open or fold a section by its title, as clicking its heading would. */
export function setFold(title: string, open: boolean): void {
  folds = withFold(folds, title, open);
  try {
    localStorage.setItem(KEY, JSON.stringify(folds));
  } catch {
    /* private mode: folds last this run only */
  }
  listeners.forEach((fn) => fn());
}

export function useFold(title: string, startFolded = false): [boolean, () => void] {
  const now = useSyncExternalStore(
    (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    () => folds,
    () => folds,
  );
  const open = isOpen(now, title, startFolded);
  const toggle = () => setFold(title, !open);
  return [open, toggle];
}
