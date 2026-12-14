// Help text lives on the element as data attributes; the nearest HoverScope shows it in its help
// bar while the mouse is over it: one place to read, always the same place. Where no help bar is
// in reach (the Layers panel, the top bar, the tools, dialogs) it is shown as a tooltip instead.

export const HELP_DEFAULT = "Point at anything to read what it does. Right-click resets a control.";

/** Attributes that give an element help text, under a name shown in bold. */
export function helpAttrs(name: string | undefined, help: string | undefined): Record<string, string> {
  if (!help) return {};
  return name ? { "data-help": help, "data-help-name": name } : { "data-help": help };
}

type Pointed = { closest?: (selector: string) => Pointed | null; getAttribute?: (name: string) => string | null } | null;

/** The help of what is pointed at, when no help bar will show it. */
export function strayHelp<T extends Pointed>(target: T): { element: NonNullable<T>; text: string } | null {
  const element = target?.closest?.("[data-help]");
  const text = element?.getAttribute?.("data-help");
  if (!element || !text || element.closest?.(".hover-scope")) return null;
  const name = element.getAttribute?.("data-help-name");
  return { element: element as NonNullable<T>, text: name ? `${name}. ${text}` : text };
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
