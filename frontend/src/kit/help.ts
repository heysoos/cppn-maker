// Help text lives on the element as data attributes; the nearest HoverScope shows it in its help
// bar while the mouse is over it: one place to read, always the same place. Where no help bar is
// in reach (the Layers panel, the top bar, the tools, dialogs) it is shown as a tooltip instead.

export const HELP_DEFAULT = "Point at anything to read what it does. Right-click resets a control.";

/** Attributes that give an element help text, under a name shown in bold. `keys` says how to use
 * it (drag, right-click…): the help bar shows it on a line of its own, so help never repeats it. */
export function helpAttrs(name: string | undefined, help: string | undefined, keys?: string): Record<string, string> {
  if (!help && !keys) return {};
  return { "data-help": help ?? "", ...(name && { "data-help-name": name }), ...(keys && { "data-help-keys": keys }) };
}

/** The keys line of a control that is dragged, from what it can do. */
export function dragKeys({ reset, lock, restarts }: { reset?: boolean; lock?: boolean; restarts?: boolean }): string {
  return ["Drag, Shift for fine", "click the number to type", reset && "right-click resets", lock && "Alt-click locks", restarts && "⟲ starts the network again"].filter(Boolean).join(" · ");
}

/** The keys line of a control that is clicked. */
export function clickKeys({ reset, restarts }: { reset?: boolean; restarts?: boolean }): string {
  return [reset && "Right-click resets", restarts && "⟲ starts the network again"].filter(Boolean).join(" · ");
}

type Pointed = { closest?: (selector: string) => Pointed | null; getAttribute?: (name: string) => string | null } | null;

/** The help of what is pointed at, when no help bar will show it. */
export function strayHelp<T extends Pointed>(target: T): { element: NonNullable<T>; text: string } | null {
  const element = target?.closest?.("[data-help]");
  const text = element?.getAttribute?.("data-help");
  if (!element || text == null || element.closest?.(".hover-scope")) return null;
  const name = element.getAttribute?.("data-help-name");
  const keys = element.getAttribute?.("data-help-keys");
  return { element: element as NonNullable<T>, text: `${name ? `${name}. ${text}` : text}${keys ? ` (${keys})` : ""}` };
}

/** Show such help as the browser's own tooltip. An element's own title is left alone. */
export function installTooltips(doc: Document): void {
  doc.addEventListener("mouseover", (e) => {
    const hit = strayHelp(e.target as Element | null);
    if (!hit) return;
    const own = hit.element.hasAttribute("title") && !hit.element.hasAttribute("data-help-tip");
    if (own || hit.element.getAttribute("title") === hit.text) return;
    hit.element.setAttribute("title", hit.text);
    hit.element.setAttribute("data-help-tip", "");
  });
}
