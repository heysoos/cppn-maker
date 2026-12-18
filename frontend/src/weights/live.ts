// The weights drawer's views that follow training and edits: the change since a restore point, the
// gradient's push on each weight, and each band's share of the gradient over time (GET
// /api/layers/{id}/grads). A band is one matrix of the chain: the weights from one column to the next.
import { decode, type RestorePoint, type WeightLayer, type WeightsView } from "./view";

/** a - b, weight by weight and bias by bias. */
export function difference(a: WeightLayer[], b: WeightLayer[]): WeightLayer[] {
  return a.map((l, i) => {
    const o = b[i];
    const w = new Float32Array(l.w.length);
    for (let k = 0; k < w.length; k++) w[k] = l.w[k] - (o?.w[k] ?? 0);
    const bias = l.b && Float32Array.from(l.b, (v, k) => v - (o?.b?.[k] ?? 0));
    return { rows: l.rows, cols: l.cols, w, b: bias };
  });
}

/** The size below which a share `p` of the values' sizes fall. */
export function percentile(values: ArrayLike<number>, p: number): number {
  if (!values.length) return 0;
  const sizes = Float32Array.from(values, Math.abs).sort();
  return sizes[Math.min(sizes.length - 1, Math.floor((sizes.length - 1) * p))];
}

export function bandNames(bands: number): string[] {
  const col = (c: number) => (c === 0 ? "Inputs" : c === bands ? "Out" : `L${c}`);
  return Array.from({ length: bands }, (_, i) => `${col(i)} → ${col(i + 1)}`);
}

/** Each step's shares, smoothed (an exponential average, `keep` of the last each step). */
export function smoothShares(rows: number[][], keep = 0.95): number[][] {
  let last: number[] | null = null;
  return rows.map((row) => (last = last ? row.map((v, i) => keep * last![i] + (1 - keep) * v) : row.slice()));
}

/** Shares stacked from the bottom: each band's [below, above]. */
export function stack(shares: number[]): [number, number][] {
  let below = 0;
  return shares.map((v) => [below, (below += v)] as [number, number]);
}

/** The bands into and out of a column of neurons (0: the inputs, `bands`: the outputs). */
export function bandsOfColumn(column: number, bands: number): number[] {
  return [column - 1, column].filter((b) => b >= 0 && b < bands);
}

const energy = (l: WeightLayer) => l.w.reduce((s, v) => s + v * v, 0) || 1;

/** For each band a neuron touches, its part of that band's gradient energy (0 to 1), keyed by band. */
export function neuronShare(push: WeightLayer[], column: number, index: number): Record<number, number> {
  const out: Record<number, number> = {};
  const into = push[column - 1];
  if (into) {
    let s = 0;
    for (let k = 0; k < into.cols; k++) s += into.w[index * into.cols + k] ** 2;
    out[column - 1] = s / energy(into);
  }
  const from = push[column];
  if (from) {
    let s = 0;
    for (let j = 0; j < from.rows; j++) s += from.w[j * from.cols + index] ** 2;
    out[column] = s / energy(from);
  }
  return out;
}

/** One weight's part of its band's gradient energy. */
export function linkShare(push: WeightLayer[], band: number, neuron: number, input: number): number {
  const l = push[band];
  return l ? l.w[neuron * l.cols + input] ** 2 / energy(l) : 0;
}

/** A gain dragged `dy` px (down is positive): 1 at rest, 80 px up adds 1, and on down through zero. */
export const gainAt = (dy: number) => +(1 - dy / 80).toFixed(3);

export type Grads = { layers: WeightLayer[]; shares: number[][]; clipped: number; of: number; step: number };
type RawGrads = { layers: { rows: number; cols: number; w: string; b: string | null }[]; shares: number[][]; clipped: number; of: number; step: number };

export function decodeGrads(raw: RawGrads): Grads {
  const view = decode({ layers: raw.layers, inputs: [], outputs: [], version: 0, original: false });
  return { ...raw, layers: view.layers };
}

/** What the change view compares with, named for the drawer. */
export function refLabel(name: string | undefined): string {
  if (name === "original") return "since training started";
  return name ? `since the ${name as RestorePoint} weights` : "";
}

export type { WeightsView };
