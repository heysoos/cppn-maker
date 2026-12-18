// A short plot under the drawer's Δ histogram and ∇ share stream: against the training step, the mean
// positive part as an area above zero, the mean negative part below, and the mean size as a line;
// for the whole net, or the band pointed at (see weights/trace.ts).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { helpAttrs } from "../kit/help";
import { signColours } from "../weights/draws";
import { smoothSeries, traceRange, traceSeries, type Trace } from "../weights/trace";

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const num = (v: number) => (v === 0 ? "0" : Math.abs(v) >= 0.01 && Math.abs(v) < 1000 ? +v.toPrecision(2) + "" : v.toExponential(1));

const KINDS = {
  delta: { sym: "Δ", vars: signColours("d"), help: "Mean change since training started, per step: + above zero, - below; the line is its mean size." },
  grad: { sym: "∇", vars: signColours("g"), help: "Mean push (minus the gradient, before clipping), smoothed: + above zero, - below; the line is its mean size." },
} as const;

export function WeightsTrace({ trace, kind, band, who, running }: { trace: Trace | null; kind: "delta" | "grad"; band: number | null; who: string; running: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current!;
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { w: W, h: H } = size;
  const k = KINDS[kind];
  useEffect(() => {
    const c = canvas.current;
    if (!c || !W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const [pos, neg, ink, dim, faint, line] = [...k.vars, "--c-ink", "--c-ink-dim", "--c-ink-faint", "--c-line"].map(css);
    g.font = "600 11px system-ui";
    g.textAlign = "left";
    g.fillStyle = ink;
    g.fillText(`${k.sym} over steps`, 2, 10);
    const raw = trace && trace.steps.length ? traceSeries(trace, kind, band) : null;
    // the gradient jumps from step to step: smoothed a little, as the share stream is
    const s = raw && kind === "grad" ? smoothSeries(raw, 0.9) : raw;
    g.font = "11px system-ui";
    g.textAlign = "right";
    g.fillStyle = dim;
    if (!s) {
      g.fillStyle = faint;
      g.fillText(running ? "Recording…" : "Not training", W - 2, 10);
      return;
    }
    const n = s.steps.length;
    g.fillText(`${who || "all"}  |${k.sym}| ${num(s.mag[n - 1])}`, W - 2, 10);
    const pad = { l: 2, r: 2, t: 17, b: 13 };
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const [lo, hi] = traceRange(s, kind === "grad" ? 0.98 : 1); // the gradient's early spikes run off the top
    const s0 = s.steps[0];
    const span = Math.max(1, s.steps[n - 1] - s0);
    const X = (i: number) => pad.l + (n === 1 ? iw : ((s.steps[i] - s0) / span) * iw);
    const Y = (v: number) => pad.t + ((hi - v) / (hi - lo)) * ih;
    const area = (vals: number[], colour: string) => {
      g.beginPath();
      g.moveTo(X(0), Y(0));
      for (let i = 0; i < n; i++) g.lineTo(X(i), Y(vals[i]));
      g.lineTo(X(n - 1), Y(0));
      g.closePath();
      g.globalAlpha = 0.6;
      g.fillStyle = colour;
      g.fill();
      g.globalAlpha = 1;
    };
    g.save();
    g.beginPath();
    g.rect(pad.l, pad.t - 1, iw, ih + 2);
    g.clip();
    area(s.pos, pos);
    area(s.neg, neg);
    g.strokeStyle = line;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(pad.l, Math.round(Y(0)) + 0.5);
    g.lineTo(pad.l + iw, Math.round(Y(0)) + 0.5);
    g.stroke();
    g.strokeStyle = ink;
    g.lineWidth = 1.25;
    g.beginPath();
    for (let i = 0; i < n; i++) (i ? g.lineTo : g.moveTo).call(g, X(i), Y(s.mag[i]));
    g.stroke();
    g.restore();
    g.fillStyle = faint;
    g.font = "10.5px system-ui";
    g.textAlign = "left";
    g.fillText(`step ${s0}`, pad.l, H - 2);
    g.textAlign = "right";
    g.fillText(`${s.steps[n - 1]}`, pad.l + iw, H - 2);
  }, [trace, kind, band, who, running, W, H, k]);
  return (
    <div className="weights-trace" ref={box} {...helpAttrs(`${k.sym} over steps`, k.help, "Point at a band, a column, a neuron or a weight for its layer")}>
      <canvas ref={canvas} style={{ width: W, height: H }} />
    </div>
  );
}
