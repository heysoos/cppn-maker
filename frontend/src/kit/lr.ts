// What the learning-rate schedule picture draws: the rate along a run from the start (warmup,
// then the stepped decay or a cosine to the stop), the stop, and the powers of ten for its grid.
// Kept apart from the drawing so it can be tested. rateAt mirrors the engine's learning_rate.

export type LrInput = { lr: number; decay: number; every: number; maxSteps: number; warmup?: number; schedule?: "step" | "cosine"; lrEnd?: number };
export type LrPoint = { at: number; lr: number };
export type LrPlan = { steps: LrPoint[]; points: LrPoint[]; span: number; stop: number | null; lo: number; hi: number; decades: number[] };

/** The rate of the step taken after `step` steps of a run from the start. */
export function rateAt({ lr, decay, every, maxSteps, warmup = 0, schedule = "step", lrEnd = 0.1 }: LrInput, step: number): number {
  let rate: number;
  if (schedule === "cosine" && maxSteps > 0) {
    const p = Math.min(1, Math.max(0, (step - warmup) / Math.max(1, maxSteps - warmup)));
    rate = lr * (lrEnd + (1 - lrEnd) * 0.5 * (1 + Math.cos(Math.PI * p)));
  } else {
    rate = lr * decay ** Math.floor(step / every);
  }
  return warmup > 0 ? rate * Math.min(1, (step + 1) / warmup) : rate;
}

export function lrPlan(input: LrInput): LrPlan {
  const { lr, decay, every, maxSteps } = input;
  const stop = maxSteps > 0 ? maxSteps : null;
  const span = stop ? stop * 1.15 : Math.max(every * 6, 1000, (input.warmup ?? 0) * 4);
  const end = stop ?? span;
  const steps: LrPoint[] = [];
  for (let k = 0; k * every <= end && k < 400; k++) steps.push({ at: k * every, lr: lr * decay ** k });
  // the line: evenly spaced samples, plus both sides of every decay step so the steps stay square
  const at = new Set<number>();
  for (let i = 0; i <= 240; i++) at.add((i / 240) * end);
  const stepped = !(input.schedule === "cosine" && stop);
  if (stepped) for (const s of steps.slice(1)) at.add(s.at - 1e-6).add(s.at);
  const floor = stepped ? 0 : lr * 1e-3; // a cosine to 0 would take a log scale with it
  const points = [...at].sort((a, b) => a - b).map((s) => ({ at: s, lr: Math.max(floor, rateAt(input, Math.max(0, s))) }));
  const low = Math.min(...points.map((p) => p.lr));
  const hi = Math.ceil(Math.log10(lr) - 1e-9);
  const lo = Math.min(Math.floor(Math.log10(low) + 1e-9), hi - 1);
  const decades: number[] = [];
  for (let e = hi; e >= lo; e--) decades.push(e);
  return { steps, points, span, stop, lo, hi, decades };
}
