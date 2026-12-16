// One word for one thing, in British spelling (docs/ui-style.md, "Words"). This reads the UI's
// source and fails on a word the vocabulary has replaced.
import { describe, expect, it } from "vitest";

const SOURCES = import.meta.glob(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** Replaced word -> the word to use instead. */
const REPLACED: [RegExp, string][] = [
  [/\bRandomiz/, "Randomise (British spelling)"],
  [/\bRoll\b/, "Randomise: the dice is always called Randomise"],
  [/Add an input/, "+ Input: adding is always + Noun"],
  [/Import mask/, "+ Mask: adding is always + Noun"],
  [/Show only this layer/, "the solo dot on the layer row"],
  [/helpAttrs\("Curve/, "Tone curve: the curve is always named for what it does"],
];

describe("the UI's words", () => {
  const files = Object.entries(SOURCES);

  it("reads the UI's source", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it.each(REPLACED)("never uses %s", (word, instead) => {
    const found = files.flatMap(([file, text]) => text.split("\n").flatMap((line, i) => (word.test(line) ? [`${file}:${i + 1}  use ${instead}`] : [])));
    expect(found).toEqual([]);
  });
});
