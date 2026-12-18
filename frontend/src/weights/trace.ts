// Traces of a watched run over its steps, for the drawer's Δ and ∇ views: per band (one matrix of
// the chain, its biases with it), the mean positive part, the mean negative part and the mean size
// of the change since the original and of the push (minus the gradient, before clipping). Means are
// over all of a band's parameters, so a band's mean |x| is its + minus its -.

export type RawTrace = { steps: number[]; sizes: number[]; values: string };
/** values: (points, layers, 4) row-major: Δ+, Δ-, ∇+, ∇- */
export type Trace = { steps: number[]; sizes: number[]; layers: number; values: Float32Array };
export type Series = { steps: number[]; pos: number[]; neg: number[]; mag: number[] };

export function decodeTrace(raw: RawTrace | undefined | null): Trace | null {
  if (!raw || !raw.steps.length || !raw.values) return null;
  const bin = atob(raw.values);
  const bytes = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  return { steps: raw.steps, sizes: raw.sizes, layers: raw.sizes.length, values: new Float32Array(bytes.buffer) };
}

/** One band's series (`band` null, or not a band: the whole net, each band weighted by its size). */
export function traceSeries(t: Trace, kind: "delta" | "grad", band: number | null): Series {
  const at = kind === "delta" ? 0 : 2;
  const L = t.layers;
  const one = band !== null && band >= 0 && band < L;
  const total = t.sizes.reduce((s, v) => s + v, 0) || 1;
  const pos: number[] = [];
  const neg: number[] = [];
  t.steps.forEach((_, k) => {
    let p = 0;
    let n = 0;
    if (one) {
      p = t.values[(k * L + band) * 4 + at];
      n = t.values[(k * L + band) * 4 + at + 1];
    } else {
      for (let l = 0; l < L; l++) {
        p += t.values[(k * L + l) * 4 + at] * t.sizes[l];
        n += t.values[(k * L + l) * 4 + at + 1] * t.sizes[l];
      }
      p /= total;
      n /= total;
    }
    pos.push(p);
    neg.push(n);
  });
  return { steps: t.steps, pos, neg, mag: pos.map((p, k) => p - neg[k]) };
}

/** An exponential average along the steps (`keep` of the last each point), for the noisy gradient. */
export function smoothSeries(s: Series, keep: number): Series {
  const ema = (v: number[]) => {
    let last: number | null = null;
    return v.map((x) => (last = last === null ? x : keep * last + (1 - keep) * x));
  };
  return { steps: s.steps, pos: ema(s.pos), neg: ema(s.neg), mag: ema(s.mag) };
}

/** The values the plot spans: from the lowest negative to the largest size, zero always inside.
 * With `q` below 1, the `q` quantile of each instead, so a few spikes do not flatten the rest. */
export function traceRange(s: Series, q = 1): [number, number] {
  const at = (v: number[]) => {
    if (!v.length) return 0;
    const sorted = v.slice().sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))];
  };
  const lo = Math.min(0, -at(s.neg.map((v) => -v)));
  const hi = Math.max(0, at(s.mag), at(s.pos));
  if (hi - lo < 1e-30) return [-1e-30, 1e-30];
  return [lo, hi];
}

/** The band the traces follow: the one pointed at in the share stream, a link's, the band into a
 * hovered (or else the focused) neuron or column; null for the whole net. */
export function traceBand(p: { band: number | null; hl: { l: number } | null; hover: { col: number; i?: number } | null; focus: { col: number } | null }): number | null {
  if (p.band !== null) return p.band;
  if (p.hl) return p.hl.l;
  const col = p.hover?.col ?? p.focus?.col;
  return col !== undefined && col > 0 ? col - 1 : null;
}
