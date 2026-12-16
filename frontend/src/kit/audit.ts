// A layout check for the rules in docs/ui-style.md. The pure helpers are tested in vitest; run
// the whole check in the app with `?audit` (findings go to the console and are outlined on the
// page) or call `window.cppnAudit()` from the console.

type Box = { left: number; top: number; right: number; bottom: number };

/** Two rectangles share more than a pixel. */
export function overlap(a: Box, b: Box): boolean {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
}

/** Links on more than a pair of separate elements of a section: a picture part and the setting it
 *  shows may share one, nothing more (one inside its own link counts once). */
export function sharedLinks(items: { link: string; inside: string[] }[]): string[] {
  const counts = new Map<string, number>();
  for (const it of items) if (!it.inside.includes(it.link)) counts.set(it.link, (counts.get(it.link) ?? 0) + 1);
  return [...counts].filter(([, n]) => n > 2).map(([l]) => l);
}

/** How many pixels a row falls short of its container's width (under a pixel counts as none). */
export function shortOf(row: number, container: number): number {
  const d = container - row;
  return d < 1 ? 0 : d;
}

/** Text wider than its box: cut off or spilling out (docs/ui-style.md: names are never cut short).
 *  A box that scrolls is meant to hold more than it shows. */
export function cutShort({ scroll, client, overflow }: { scroll: number; client: number; overflow: string }): boolean {
  return client > 0 && overflow !== "auto" && overflow !== "scroll" && scroll - client >= 1;
}

export type Finding = { rule: string; what: string; el: Element };

function name(el: Element) {
  return el.closest(".section")?.querySelector("h3")?.textContent ?? el.className.toString();
}

/** Text drawn over a line or path of the same drawing (docs/ui-style.md: text never on lines). */
function textOnLines(svg: SVGSVGElement, out: Finding[]) {
  const strokes = [...svg.querySelectorAll<SVGGeometryElement>("path, line, polyline")].filter((s) => !s.closest("[data-audit-ignore]") && getComputedStyle(s).stroke !== "none");
  for (const t of svg.querySelectorAll<SVGTextElement>("text")) {
    const b = t.getBBox();
    for (const s of strokes) {
      const ctm = s.getCTM()?.inverse().multiply(t.getCTM() ?? new DOMMatrix());
      const hit = [0.15, 0.5, 0.85].some((fx) =>
        [0.3, 0.7].some((fy) => {
          const p = new DOMPoint(b.x + b.width * fx, b.y + b.height * fy).matrixTransform(ctm);
          const sp = svg.createSVGPoint();
          sp.x = p.x;
          sp.y = p.y;
          return s.isPointInStroke(sp);
        }),
      );
      if (hit) {
        out.push({ rule: "text-on-line", what: `"${t.textContent}" crosses a line in ${name(svg)}`, el: t });
        break;
      }
    }
  }
}

export function runAudit(root: ParentNode = document): Finding[] {
  const out: Finding[] = [];
  const tileCap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tile-pic")) || 28;
  for (const sec of root.querySelectorAll(".section")) {
    if (!sec.querySelector(":scope > .section-head .section-fold")) out.push({ rule: "fold", what: `section ${name(sec)} does not fold`, el: sec });
    const linked = [...sec.querySelectorAll("[data-link]")].map((el) => {
      const inside: string[] = [];
      for (let p = el.parentElement; p && p !== sec; p = p.parentElement) if (p.dataset.link) inside.push(p.dataset.link);
      return { link: (el as HTMLElement).dataset.link!, inside };
    });
    for (const l of sharedLinks(linked)) out.push({ rule: "shared-link", what: `"${l}" is on several elements of ${name(sec)}: hovering lights them all`, el: sec });
    const body = sec;
    const cs = getComputedStyle(body);
    const w = body.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    for (const row of body.children) {
      if (row.matches(".section-head, p")) continue; // text keeps its reading measure
      const r = row.getBoundingClientRect();
      if (r.width > 0 && getComputedStyle(row).display !== "inline" && shortOf(r.width, w) > 4)
        out.push({ rule: "short-row", what: `a row of ${name(sec)} is ${Math.round(shortOf(r.width, w))}px short of the panel`, el: row });
    }
  }
  for (const pic of root.querySelectorAll(".kit-tiles .kit-picture, .kit-tiles .kit-icon"))
    if (pic.getBoundingClientRect().height > tileCap + 1) out.push({ rule: "tile-pic", what: `a tile picture in ${name(pic)} is taller than --tile-pic`, el: pic });
  for (const svg of root.querySelectorAll<SVGSVGElement>(".side svg")) textOnLines(svg, out);
  for (const el of root.querySelectorAll<HTMLElement>(".side *, .dialog *")) {
    const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
    if (own && el.offsetParent && cutShort({ scroll: el.scrollWidth, client: el.clientWidth, overflow: getComputedStyle(el).overflowX }))
      out.push({ rule: "cut-short", what: `"${el.textContent!.trim().slice(0, 40)}" is ${el.scrollWidth - el.clientWidth}px too wide in ${name(el)}`, el });
  }
  return out;
}

/** Log the findings and outline them on the page. */
export function showAudit(): Finding[] {
  const found = runAudit();
  for (const f of found) (f.el as HTMLElement).style.outline = "2px dashed var(--c-danger)";
  console.table(found.map(({ rule, what }) => ({ rule, what })));
  return found;
}
