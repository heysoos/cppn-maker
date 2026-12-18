// Which section each tab's rail shows. One section at a time; the choice is kept between runs
// (localStorage), per tab. A saved name the rail no longer has falls back to the first choice.
import { useSyncExternalStore } from "react";

export type RailTab = "network" | "train";
type Saved = Record<string, string>;
const KEY = "cppn:rail";

export function chosenOf(saved: Saved, tab: RailTab, names: string[], first: string): string {
  const s = saved[tab];
  return typeof s === "string" && names.includes(s) ? s : first;
}

/** The next (dir 1) or previous (dir -1) section, wrapping at both ends. */
export function stepRail(names: string[], current: string, dir: 1 | -1): string {
  const i = names.indexOf(current);
  return names[(i + dir + names.length) % names.length];
}

let saved: Saved = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
})();
const listeners = new Set<() => void>();

export function setRail(tab: RailTab, name: string): void {
  saved = { ...saved, [tab]: name };
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* private mode: the choice lasts this run only */
  }
  listeners.forEach((fn) => fn());
}

export function useRail(tab: RailTab, names: string[], first: string): [string, (name: string) => void] {
  const now = useSyncExternalStore(
    (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    () => saved,
    () => saved,
  );
  return [chosenOf(now, tab, names, first), (name) => setRail(tab, name)];
}
