// Caret and selection maths for editing text on the canvas. Places are code point indices, as in the
// layout: 0 is before the first character, text length after the last.

import type { Layout, Line } from "./layout";

export type Selection = { anchor: number; focus: number };

export const chars = (text: string) => Array.from(text);
export const lengthOf = (text: string) => chars(text).length;
export const ordered = (s: Selection): [number, number] => (s.anchor <= s.focus ? [s.anchor, s.focus] : [s.focus, s.anchor]);
export const collapsed = (s: Selection) => s.anchor === s.focus;
export const caret = (at: number): Selection => ({ anchor: at, focus: at });

/** The selected text. */
export function selected(text: string, s: Selection): string {
  const [a, b] = ordered(s);
  return chars(text).slice(a, b).join("");
}

/** Type `insert` over the selection. */
export function replace(text: string, s: Selection, insert: string): { text: string; sel: Selection } {
  const cs = chars(text);
  const [a, b] = ordered(s);
  const add = chars(insert.replace(/\r\n?/g, "\n"));
  return { text: [...cs.slice(0, a), ...add, ...cs.slice(b)].join(""), sel: caret(a + add.length) };
}

const isSpace = (c: string | undefined) => c !== undefined && /\s/u.test(c);
const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_'’]/u.test(c);

/** The place one word on: past spaces, then past the word (or one other character). */
export function wordRight(text: string, at: number): number {
  const cs = chars(text);
  let i = at;
  while (i < cs.length && isSpace(cs[i])) i++;
  if (i < cs.length && isWord(cs[i])) while (i < cs.length && isWord(cs[i])) i++;
  else if (i < cs.length) i++;
  return i;
}

export function wordLeft(text: string, at: number): number {
  const cs = chars(text);
  let i = at;
  while (i > 0 && isSpace(cs[i - 1])) i--;
  if (i > 0 && isWord(cs[i - 1])) while (i > 0 && isWord(cs[i - 1])) i--;
  else if (i > 0) i--;
  return i;
}

/** The word (or run of spaces, or single other character) around a place: what a double-click selects. */
export function wordAt(text: string, at: number): Selection {
  const cs = chars(text);
  if (!cs.length) return caret(0);
  const i = Math.min(at, cs.length - 1);
  const kind = (c: string) => (isWord(c) ? 1 : isSpace(c) && c !== "\n" ? 2 : 3);
  const k = kind(cs[i]);
  if (k === 3) return { anchor: i, focus: i + 1 };
  let a = i;
  let b = i + 1;
  while (a > 0 && kind(cs[a - 1]) === k) a--;
  while (b < cs.length && kind(cs[b]) === k) b++;
  return { anchor: a, focus: b };
}

/** Delete back (Backspace) or forward (Delete): the selection, else a character or a word. */
export function erase(text: string, s: Selection, forward: boolean, word: boolean): { text: string; sel: Selection } {
  if (!collapsed(s)) return replace(text, s, "");
  const n = lengthOf(text);
  const at = s.focus;
  const to = forward ? (word ? wordRight(text, at) : Math.min(n, at + 1)) : word ? wordLeft(text, at) : Math.max(0, at - 1);
  return replace(text, { anchor: at, focus: to }, "");
}

/** The line a caret place is drawn on: a place where a line wrapped belongs to the line it starts. */
export function lineIndex(lay: Layout, at: number): number {
  const lines = lay.lines;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const next = lines[i + 1];
    if (at < l.start) continue;
    if (at < l.end || (at === l.end && !(next && next.start === at))) return i;
  }
  return lines.length - 1;
}

/** Where to draw the caret: x on the line's baseline (text pixels). */
export function caretPoint(lay: Layout, at: number): { x: number; y: number; line: number } {
  const n = lineIndex(lay, at);
  const l = lay.lines[n];
  return { x: l.carets[Math.max(0, Math.min(at - l.start, l.carets.length - 1))], y: l.y, line: n };
}

function nearestIn(l: Line, x: number, last: boolean): number {
  // a wrapped line's own end is the next line's start: the caret goes no further than its last character
  const top = last ? l.carets.length - 1 : Math.max(0, l.carets.length - 2);
  let best = 0;
  for (let i = 1; i <= top; i++) if (Math.abs(l.carets[i] - x) < Math.abs(l.carets[best] - x)) best = i;
  return l.start + best;
}

const endsParagraph = (lay: Layout, n: number) => n === lay.lines.length - 1 || lay.lines[n + 1].start !== lay.lines[n].end;

/** The caret place nearest a point in text pixels. */
export function hit(lay: Layout, x: number, y: number): number {
  let best = 0;
  let bestDist = Infinity;
  lay.lines.forEach((l, i) => {
    const mid = l.y + (lay.descent - lay.ascent) / 2;
    const d = Math.abs(y - mid);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return nearestIn(lay.lines[best], x, endsParagraph(lay, best));
}

/** One line up (-1) or down (+1), keeping as close to `x` as the line allows. */
export function lineStep(lay: Layout, at: number, dir: -1 | 1, x?: number): number {
  const p = caretPoint(lay, at);
  const n = p.line + dir;
  if (n < 0) return 0;
  if (n >= lay.lines.length) return lay.lines[lay.lines.length - 1].end;
  return nearestIn(lay.lines[n], x ?? p.x, endsParagraph(lay, n));
}

/** Home and End: the ends of the caret's line. */
export function lineStart(lay: Layout, at: number): number {
  return lay.lines[lineIndex(lay, at)].start;
}

export function lineEnd(lay: Layout, at: number): number {
  const n = lineIndex(lay, at);
  const l = lay.lines[n];
  return endsParagraph(lay, n) ? l.end : Math.max(l.start, l.end - 1);
}

/** The whole line around a place: what a triple-click selects. */
export function lineAt(lay: Layout, at: number): Selection {
  const l = lay.lines[lineIndex(lay, at)];
  return { anchor: l.start, focus: l.end };
}

/** Each selected run of each line, as [x0, x1, baseline] in text pixels, for drawing the highlight. */
export function highlights(lay: Layout, s: Selection): [number, number, number][] {
  const [a, b] = ordered(s);
  if (a === b) return [];
  const out: [number, number, number][] = [];
  lay.lines.forEach((l, n) => {
    const from = Math.max(a, l.start);
    const to = Math.min(b, l.end);
    const breaks = b > l.end && endsParagraph(lay, n) && n < lay.lines.length - 1; // the line break itself is selected
    if (from > to || (from === to && !breaks)) return;
    const x0 = l.carets[from - l.start];
    let x1 = l.carets[to - l.start];
    if (breaks) x1 += lay.size * 0.3;
    out.push([x0, x1, l.y]);
  });
  return out;
}
