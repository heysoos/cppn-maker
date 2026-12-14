// What the learning-rate schedule picture draws: the rate at each decay step, the stop, and the
// powers of ten for its grid. Kept apart from the drawing so it can be tested.

export type LrInput = { lr: number; decay: number; every: number; maxSteps: number };
export type LrPlan = { steps: { at: number; lr: number }[]; span: number; stop: number | null; lo: number; hi: number; decades: number[] };

export function lrPlan({ lr, decay, every, maxSteps }: LrInput): LrPlan {
  const stop = maxSteps > 0 ? maxSteps : null;
  const span = stop ? stop * 1.15 : Math.max(every * 6, 1000);
  const steps: { at: number; lr: number }[] = [];
  for (let k = 0; k * every <= (stop ?? span) && k < 400; k++) steps.push({ at: k * every, lr: lr * decay ** k });
  const last = steps[steps.length - 1].lr;
  const hi = Math.ceil(Math.log10(lr) - 1e-9);
  const lo = Math.min(Math.floor(Math.log10(last) + 1e-9), hi - 1);
  const decades: number[] = [];
  for (let e = hi; e >= lo; e--) decades.push(e);
  return { steps, span, stop, lo, hi, decades };
}
