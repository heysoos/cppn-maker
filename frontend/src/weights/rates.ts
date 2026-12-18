// Learning rates by column, neuron or weight (TrainSpec.rates): each entry scales the training update
// of what it covers, relative to the layer's learning rate, or freezes it. A column covers its
// neurons' incoming weights and biases; the factors of a column, a neuron and a weight multiply.
export type Rate = { column: number; neuron: number | null; input: number | null; scale: number; frozen: boolean };

export const RATE_MIN = 0.05;
export const RATE_MAX = 10;

const same = (a: number | null | undefined, b: number | null | undefined) => (a ?? null) === (b ?? null);

export function rateOf(rates: Rate[] | undefined, column: number, neuron?: number | null, input?: number | null): Rate | undefined {
  return rates?.find((e) => e.column === column && same(e.neuron, neuron) && same(e.input, input));
}

const f = (e: Rate | undefined) => (!e ? 1 : e.frozen ? 0 : e.scale);

/** The update's factor on one weight (or, with no input, on a neuron's bias). */
export function factorOf(rates: Rate[] | undefined, column: number, neuron: number, input?: number): number {
  return f(rateOf(rates, column)) * f(rateOf(rates, column, neuron)) * (input === undefined ? 1 : f(rateOf(rates, column, neuron, input)));
}

/** A rate after `notches` of the wheel (negative = up, faster), about 10% each, snapping to 1. */
export function rateAfterWheel(scale: number, notches: number): number {
  const next = Math.min(RATE_MAX, Math.max(RATE_MIN, scale * 1.1 ** -notches));
  if ((scale - 1) * (next - 1) < 0 || Math.abs(next - 1) < 0.03) return 1;
  return +next.toPrecision(3);
}

/** A rate after a vertical drag of `dy` px from `from` (up = faster): about 10% per 20 px, resting on 1 near it. */
export function rateAfterDrag(from: number, dy: number): number {
  const next = Math.min(RATE_MAX, Math.max(RATE_MIN, from * 1.1 ** (-dy / 20)));
  return Math.abs(next - 1) < 0.03 ? 1 : +next.toPrecision(3);
}

/** The Out column (the colour layer): the inputs are column 0, then one column per hidden layer. */
export const outColumn = (net: { widths: number[] }) => net.widths.length + 1;

/** A rate's scale, always to two decimals (whole from 10). */
export const scaleLabel = (scale: number) => `×${scale >= 10 ? Math.round(scale) : scale.toFixed(2)}`;
export const rateLabel = (e: Rate) => (e.frozen ? "frozen" : scaleLabel(e.scale));
