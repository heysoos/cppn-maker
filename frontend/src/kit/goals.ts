// Which goal's settings show under the tiles. Kept apart from the drawing so it can be tested.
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
