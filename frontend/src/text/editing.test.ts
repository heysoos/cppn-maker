import { describe, expect, it } from "vitest";
import fixture from "../../../tests/fixtures/text_layout_cases.json";
import { layout, type Metrics } from "./layout";
import { caretPoint, erase, highlights, hit, lineAt, lineEnd, lineIndex, lineStart, lineStep, replace, selected, wordAt, wordLeft, wordRight } from "./editing";

const metrics = fixture.metrics as unknown as Metrics;
const lay = (text: string, box: [number, number] | null = null) => layout(text, metrics, 72, { size: 100, box });

describe("typing and deleting", () => {
  it("replaces the selection and puts the caret after what was typed", () => {
    expect(replace("hello", { anchor: 1, focus: 4 }, "ipp")).toEqual({ text: "hippo", sel: { anchor: 4, focus: 4 } });
    expect(replace("ab", { anchor: 2, focus: 0 }, "x\r\ny")).toEqual({ text: "x\ny", sel: { anchor: 3, focus: 3 } });
  });
  it("counts characters, not UTF-16 units", () => {
    expect(replace("a😀b", { anchor: 2, focus: 2 }, "c").text).toBe("a😀cb");
    expect(erase("a😀b", { anchor: 2, focus: 2 }, false, false).text).toBe("ab");
  });
  it("deletes a character or a word, back or forward", () => {
    expect(erase("one two", { anchor: 7, focus: 7 }, false, false).text).toBe("one tw");
    expect(erase("one two", { anchor: 7, focus: 7 }, false, true).text).toBe("one ");
    expect(erase("one two", { anchor: 0, focus: 0 }, true, true).text).toBe(" two");
    expect(erase("one two", { anchor: 1, focus: 5 }, true, false)).toEqual({ text: "owo", sel: { anchor: 1, focus: 1 } });
  });
  it("gives the selected text for copying", () => {
    expect(selected("hello world", { anchor: 11, focus: 6 })).toBe("world");
  });
});

describe("moving by words", () => {
  it("steps over spaces and then a word", () => {
    expect(wordRight("one two  three", 0)).toBe(3);
    expect(wordRight("one two  three", 3)).toBe(7);
    expect(wordLeft("one two  three", 14)).toBe(9);
    expect(wordLeft("one two  three", 9)).toBe(4);
    expect(wordRight("a, b", 1)).toBe(2);
  });
  it("double-click selects the word, the spaces or the mark under it", () => {
    expect(wordAt("one two", 5)).toEqual({ anchor: 4, focus: 7 });
    expect(wordAt("one  two", 3)).toEqual({ anchor: 3, focus: 5 });
    expect(wordAt("a.b", 1)).toEqual({ anchor: 1, focus: 2 });
    expect(wordAt("end", 3)).toEqual({ anchor: 0, focus: 3 });
  });
});

describe("lines", () => {
  const wrapped = lay("the quick brown fox", [600, 2000]);
  it("wraps the test text", () => expect(wrapped.lines.length).toBeGreaterThan(1));
  it("puts a place where a line wrapped at the start of the next line", () => {
    const second = wrapped.lines[1];
    expect(lineIndex(wrapped, second.start)).toBe(1);
    expect(caretPoint(wrapped, second.start)).toEqual({ x: second.carets[0], y: second.y, line: 1 });
  });
  it("finds the place nearest a point", () => {
    const l = wrapped.lines[1];
    expect(hit(wrapped, l.carets[2] + 1, l.y - 10)).toBe(l.start + 2);
    expect(hit(wrapped, -500, wrapped.lines[0].y)).toBe(0);
    expect(hit(wrapped, 1e6, wrapped.lines[0].y)).toBe(wrapped.lines[0].end - 1); // not past the wrap
    const last = wrapped.lines[wrapped.lines.length - 1];
    expect(hit(wrapped, 1e6, 1e6)).toBe(last.end);
  });
  it("Home, End, up and down stay on lines", () => {
    const l = wrapped.lines[1];
    expect(lineStart(wrapped, l.start + 2)).toBe(l.start);
    expect(lineEnd(wrapped, 2)).toBe(wrapped.lines[0].end - 1);
    const last = wrapped.lines[wrapped.lines.length - 1];
    expect(lineEnd(wrapped, last.start)).toBe(last.end);
    expect(lineStep(wrapped, 0, 1)).toBe(wrapped.lines[1].start);
    expect(lineStep(wrapped, wrapped.lines[1].start + 1, -1)).toBe(1);
    expect(lineStep(wrapped, 0, -1)).toBe(0);
  });
  it("triple-click selects the line", () => {
    const l = wrapped.lines[1];
    expect(lineAt(wrapped, l.start + 1)).toEqual({ anchor: l.start, focus: l.end });
  });
  it("highlights each selected run, the line break too", () => {
    const two = lay("ab\ncd");
    const runs = highlights(two, { anchor: 1, focus: 4 });
    expect(runs.length).toBe(2);
    expect(runs[0][0]).toBe(two.lines[0].carets[1]);
    expect(runs[0][1]).toBeGreaterThan(two.lines[0].carets[2]);
    expect(runs[1]).toEqual([two.lines[1].carets[0], two.lines[1].carets[1], two.lines[1].y]);
    expect(highlights(two, { anchor: 2, focus: 2 })).toEqual([]);
  });
});
