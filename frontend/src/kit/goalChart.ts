// What a goal's chart says and where its lines go. The engine sends the numbers
// (GET /api/layers/{id}/chart/{goal}); the chart is drawn in GoalChart.tsx.

export type GoalChartData =
  | { type: "histogram"; of: "brightness" | "red" | "green" | "blue" | "opacity"; target: number[]; layer: number[] }
  | { type: "profile"; of: "opacity" | "brightness"; target: number[]; layer: number[]; edge: number }
  | { type: "spectrum"; target: number[]; layer: number[]; band: [number, number] }
  | { type: "style"; target: string[]; layer: string[]; gaps: number[] | null }
  | { type: "layers"; names: string[]; values: number[] };

export type ChartWords = {
  caption: string;
  /** What the low and high ends of the x axis are. */
  ends: [string, string];
  /** What the line the layer is compared with is called in the key; none for bars. */
  target?: string;
  /** Said on the right of the caption where there is no key. */
  note?: string;
};

const HISTOGRAM_ENDS: Record<string, [string, string]> = { brightness: ["black", "white"], opacity: ["clear", "solid"] };

export function chartWords(c: GoalChartData): ChartWords {
  switch (c.type) {
    case "histogram":
      return { caption: `${c.of[0].toUpperCase()}${c.of.slice(1)} histogram`, ends: HISTOGRAM_ENDS[c.of] ?? ["none", "full"], target: "target" };
    case "profile":
      return { caption: `${c.of === "opacity" ? "Opacity" : "Brightness"} from the middle`, ends: ["middle", "corner"], target: "asked" };
    case "spectrum":
      return { caption: "Power by detail size", ends: ["coarse", "fine"], target: "target" };
    case "style":
      return { caption: "Texture gap by size", ends: ["fine", "large"], note: "0 = same as target" };
    case "layers":
      return { caption: "Weight change by layer", ends: ["input", "output"], note: "since the anchor was set" };
  }
}

/** The lowest and highest of these lines, with a little room above and below. */
export function span(lines: number[][]): [number, number] {
  const all = lines.flat().filter(Number.isFinite);
  let lo = all.length ? Math.min(...all) : 0;
  let hi = all.length ? Math.max(...all) : 1;
  if (hi - lo < 1e-6) {
    lo -= 0.5;
    hi += 0.5;
  }
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}

/** A line's points across `width`, `lo` at the bottom and `hi` at the top, `inset` from each. */
export function linePoints(values: number[], width: number, height: number, lo: number, hi: number, inset = 0): [number, number][] {
  const n = Math.max(1, values.length - 1);
  return values.map((v, i) => [(i / n) * width, inset + (1 - (v - lo) / (hi - lo)) * (height - 2 * inset)]);
}

export const pathOf = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
