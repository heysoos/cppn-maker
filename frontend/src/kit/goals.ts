// Which goal's settings show under the tiles, and how the + Goal menu is grouped. Kept apart from
// the drawing so it can be tested.
import { CATEGORIES, type AddItem, type Category } from "../settings/objectives";

/** The goal whose settings are open: the one chosen, or the first while none is. */
export function selectedGoal(ids: readonly string[], wanted: string | null): string | null {
  if (wanted !== null && ids.includes(wanted)) return wanted;
  return ids[0] ?? null;
}

/** The goal to show once `removed` is gone: the one that takes its place, else the one before. */
export function afterRemove(ids: readonly string[], removed: string): string | null {
  const k = ids.indexOf(removed);
  const rest = ids.filter((id) => id !== removed);
  return rest[Math.min(k, rest.length - 1)] ?? null;
}

/** The + Goal menu: one group per category in legend order, new targets before anchors. */
export function addMenu(items: readonly AddItem[]): { category: Category; items: AddItem[] }[] {
  return (Object.keys(CATEGORIES) as Category[])
    .map((category) => ({ category, items: items.filter((i) => i.category === category).sort((x, y) => Number(x.anchor) - Number(y.anchor)) }))
    .filter((g) => g.items.length > 0);
}
