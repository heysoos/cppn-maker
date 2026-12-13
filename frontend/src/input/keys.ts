// Which keys belong to the focused control rather than to the app's shortcuts.
export type Focused = { tag: string; type?: string; editable?: boolean; role?: string };

const NOT_TEXT = new Set(["range", "checkbox", "radio", "color", "button", "submit", "file"]);

/** Typing here should never trigger a shortcut. */
export function isTextEntry(el: Focused): boolean {
  if (el.editable) return true;
  if (el.tag === "TEXTAREA") return true;
  return el.tag === "INPUT" && !NOT_TEXT.has(el.type ?? "text");
}

/** Arrow keys step this control, so they must not also nudge the layer. */
export function keepsArrowKeys(el: Focused): boolean {
  return isTextEntry(el) || el.tag === "SELECT" || el.role === "slider" || (el.tag === "INPUT" && (el.type === "range" || el.type === "radio"));
}

export function describe(target: EventTarget | null): Focused | null {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) return null;
  return { tag: target.tagName, type: target instanceof HTMLInputElement ? target.type : undefined, editable: target.isContentEditable, role: target.getAttribute("role") ?? undefined };
}
