// A scrolling panel body with a help bar under it. While the mouse is inside:
// - the help bar shows the help of the nearest element with data-help (see help.ts);
// - every element whose data-link matches the hovered one gets data-lit, so a diagram and the
//   settings below it light up together. Style [data-lit] in CSS; nothing else is needed.
import { useRef, useState, type ReactNode } from "react";
import { HELP_DEFAULT } from "./help";

type Help = { name: string | null; text: string } | null;

export function HoverScope({ children, bodyClass = "" }: { children: ReactNode; bodyClass?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const lit = useRef<string | null>(null);
  const [help, setHelp] = useState<Help>(null);

  const light = (link: string | null) => {
    const r = root.current;
    if (!r || link === lit.current) return;
    r.querySelectorAll("[data-lit]").forEach((e) => e.removeAttribute("data-lit"));
    lit.current = link;
    if (link) r.querySelectorAll(`[data-link="${CSS.escape(link)}"]`).forEach((e) => e.setAttribute("data-lit", ""));
  };

  return (
    <div
      className="hover-scope"
      ref={root}
      onMouseOver={(e) => {
        const t = e.target as Element;
        const h = t.closest("[data-help]");
        const text = h?.getAttribute("data-help");
        setHelp(text ? { name: h!.getAttribute("data-help-name"), text } : null);
        light(t.closest("[data-link]")?.getAttribute("data-link") ?? null);
      }}
      onMouseLeave={() => {
        setHelp(null);
        light(null);
      }}
    >
      <div className={`hover-body ${bodyClass}`}>{children}</div>
      <div className="help-bar" aria-live="polite">
        {help ? (
          <>
            {help.name && <b>{help.name}. </b>}
            {help.text}
          </>
        ) : (
          HELP_DEFAULT
        )}
      </div>
    </div>
  );
}
