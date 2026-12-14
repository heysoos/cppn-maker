// Help text lives on the element as data attributes; the nearest HoverScope shows it in its help
// bar while the mouse is over it. No tooltips: one place to read, always the same place.

export const HELP_DEFAULT = "Point at anything to read what it does. Right-click resets a control.";

/** Attributes that give an element help text, under a name shown in bold. */
export function helpAttrs(name: string | undefined, help: string | undefined): Record<string, string> {
  if (!help) return {};
  return name ? { "data-help": help, "data-help-name": name } : { "data-help": help };
}
