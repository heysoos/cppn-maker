// A scrolling panel body with a help bar under it. While the mouse is inside:
// - the help bar shows the help of the nearest element with data-help (see help.ts);
// - every element whose data-link matches the hovered one gets data-lit, so a diagram and the
//   settings below it light up together. Style [data-lit] in CSS; nothing else is needed.
//   data-link-also names partners to light as well (a layer's activation lights its layer), both
//   ways: hovering an element linked "k" also lights elements that name "k" in data-link-also.
//   Links join a drawing to its setting elsewhere: never give siblings in one section the same
//   link, or hovering any of them lights them all (the layout audit flags it).
import { useRef, useState, type ReactNode } from "react";
import { HELP_DEFAULT } from "./help";

type Help = { name: string | null; text: string; keys: string | null } | null;

export function HoverScope({ children, bodyClass = "" }: { children: ReactNode; bodyClass?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const lit = useRef<string | null>(null);
  const [help, setHelp] = useState<Help>(null);

  const light = (el: Element | null) => {
    const r = root.current;
    const keys = el ? [el.getAttribute("data-link")!, ...(el.getAttribute("data-link-also")?.split(" ") ?? [])] : [];
    const id = keys.join(" ") || null;
    if (!r || id === lit.current) return;
    r.querySelectorAll("[data-lit]").forEach((e) => e.removeAttribute("data-lit"));
    lit.current = id;
    for (const k of keys) r.querySelectorAll(`[data-link="${CSS.escape(k)}"], [data-link-also~="${CSS.escape(k)}"]`).forEach((e) => e.setAttribute("data-lit", ""));
  };

  return (
    <div
      className="hover-scope"
      ref={root}
      onMouseOver={(e) => {
        const t = e.target as Element;
        const h = t.closest("[data-help]");
        const text = h?.getAttribute("data-help");
        setHelp(h && text != null ? { name: h!.getAttribute("data-help-name"), text, keys: h!.getAttribute("data-help-keys") } : null);
        light(t.closest("[data-link]"));
      }}
      onMouseLeave={() => {
        setHelp(null);
        light(null);
      }}
    >
      <div className={`hover-body ${bodyClass}`}>{children}</div>
      <div className="help-bar" aria-live="polite">
        <p className="help-text">
          {help ? (
            <>
              {help.name && <b>{help.name}. </b>}
              {help.text}
            </>
          ) : (
            HELP_DEFAULT
          )}
        </p>
        {help?.keys && <p className="help-keys">{help.keys}</p>}
      </div>
    </div>
  );
}
