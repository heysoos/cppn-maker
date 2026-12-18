// What the ≈ card shows for an effect training does not see exactly: the curve you see, the smooth
// stand-in training uses, its equation and one sentence. The curves follow the engine's effect.py.

export type Surrogate = {
  kind: "soft" | "skip";
  hard?: (v: number) => number;
  soft?: (v: number) => number;
  xlab?: [number, string, ("left" | "right")?][];
  eq: string;
  key?: string;
  say: string;
};

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const sstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** The engine's threshold step: smoothstep(level − s, level + s, v), or a hard step with no width. */
const step = (level: number, s: number, v: number) => (s <= 0 ? (v >= level ? 1 : 0) : sstep(level - s, level + s, v));

type Params = Record<string, unknown>;
const num = (p: Params, k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);

const TIE = 1e-3; // posterize/effect.py
const BAND = 0.25; // posterize SOFT_WIDTH, in levels

export function surrogateFor(kind: string, p: Params, trainedAs?: string): Surrogate | null {
  if (kind === "threshold") {
    const level = num(p, "level", 0.5);
    const s = num(p, "softness", 0.02);
    const ss = Math.max(s, 0.05);
    return {
      kind: "soft",
      hard: (v) => step(level, s, v),
      soft: (v) => step(level, ss, v),
      xlab: [[0, "0", "left"], [clamp(level - ss), "ℓ − s"], [clamp(level + ss), "ℓ + s"], [1, "1", "right"]],
      eq: "y = smoothstep(ℓ − s, ℓ + s, v)",
      key: "v value · ℓ level · s = max(softness, 0.05)",
      say: "A hard step is flat on both sides, so training has nothing to follow; the smooth step gives it a slope near the level.",
    };
  }
  if (kind === "posterize") {
    const n = Math.max(2, Math.round(num(p, "levels", 4)));
    const stairs = (w: number) => (v: number) => {
      const x = v * (n - 1);
      let out = 0;
      for (let k = 1; k < n; k++) {
        const edge = k - 0.5 + TIE;
        out += w > 0 ? sstep(edge - w, edge + w, x) : x >= edge ? 1 : 0;
      }
      return out / (n - 1);
    };
    const edges: [number, string][] = n <= 5 ? Array.from({ length: n - 1 }, (_, k) => [(k + 0.5) / (n - 1), `b${"₁₂₃₄"[k]}`]) : [];
    return {
      kind: "soft",
      hard: stairs(0),
      soft: stairs(BAND),
      xlab: [[0, "0", "left"], ...edges, [1, "1", "right"]],
      eq: "y = mean smoothstep(bₖ − w, bₖ + w, v)",
      key: "v channel value · bₖ band edges · w = ¼ level",
      say: "Each flat band gives no slope, so training uses a staircase with rounded risers instead.",
    };
  }
  if (kind === "halftone") {
    const r = 0.45; // a dot's edge, as a share of the plotted distance
    return {
      kind: "soft",
      hard: (d) => 1 - step(r, 0.01, d),
      soft: (d) => 1 - step(r, 0.15, d),
      xlab: [[0, "centre", "left"], [r, "r"], [1, "cell", "right"]],
      eq: "ink = 1 − smoothstep(r − e, r + e, d)",
      key: "d distance from the dot's centre · r its radius · e = 0.15 cell",
      say: "A crisp dot edge moves in whole pixels, so training widens the edge to let a slight change in darkness move it.",
    };
  }
  if (kind === "painterly")
    return {
      kind: "soft",
      eq: "y = Σ softmax(−variance) · mean",
      key: "over the four squares around each pixel",
      say: "Picking the calmest square has no slope, so training blends all four, weighted by how calm each is.",
    };
  if (trainedAs === "skip")
    return {
      kind: "skip",
      eq: "training sees the picture before this step",
      say: "It has no in-between to borrow a slope from, so training skips it and compares the step before.",
    };
  return null;
}
