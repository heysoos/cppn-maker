// Small curves that stand for a function: an activation drawn as its own graph.

export const ACTIVATIONS = ["tanh", "sin", "cos", "abs", "sigmoid", "gauss", "gabor", "finer", "none"] as const;
export const ACTIVATION_LABEL: Record<string, string> = { none: "linear" };

const HELP: Record<string, string> = {
  tanh: "an S-curve, for soft shapes",
  sin: "a wave, for repeats",
  cos: "a wave, for repeats mirrored about 0",
  abs: "a V, which folds the picture",
  sigmoid: "an S-curve from 0 to 1",
  gauss: "a bell, for soft blobs and bands",
  gabor: "a ripple under a bell (Gabor), for local ripples",
  finer: "a wave that speeds up away from 0 (FINER), for fine detail",
  none: "linear, the sum passed on",
};

/** What an activation does, in a few words. */
export function activationHelp(name: string): string {
  return HELP[name] ?? name;
}

const F: Record<string, (t: number) => number> = {
  none: (t) => t / 2,
  tanh: (t) => Math.tanh(t * 1.5),
  sin: (t) => Math.sin(t * 2.4),
  cos: (t) => Math.cos(t * 2.4),
  abs: (t) => Math.abs(t) - 1,
  sigmoid: (t) => 2 / (1 + Math.exp(-t * 2.5)) - 1,
  gauss: (t) => 2 * Math.exp(-t * t * 1.5) - 1,
  gabor: (t) => Math.cos(4 * t) * Math.exp(-t * t),
  finer: (t) => Math.sin(1.6 * (Math.abs(t) + 1) * t),
};

/** The activation's shape over -2..2, scaled to about -1..1 for drawing. */
export function activationValue(name: string, t: number): number {
  return Math.max(-1, Math.min(1, (F[name] ?? F.none)(t)));
}

/** An SVG path of the activation in the box (x, y, w, h). */
export function activationPath(name: string, x: number, y: number, w: number, h: number, steps = 48): string {
  let d = "";
  for (let k = 0; k <= steps; k++) {
    const v = activationValue(name, -2 + (4 * k) / steps);
    d += `${k ? "L" : "M"}${(x + (w * k) / steps).toFixed(1)} ${(y + h / 2 - v * h * 0.42).toFixed(1)}`;
  }
  return d;
}

/** The glyph under hidden layer `i`: a tanh network's chosen activation (the first layer linear
 * unless set), which a click changes; a sine network is sine on every layer, fixed, and so is a
 * multiplicative filter network (its sine filters multiply in). */
export function layerGlyph(net: { activation: string; activations?: readonly string[] | null }, i: number): { name: string; cycles: boolean } {
  if (net.activation === "sine" || net.activation === "mfn") return { name: "sin", cycles: false };
  return { name: net.activations?.[i] ?? (i === 0 ? "none" : "tanh"), cycles: true };
}
