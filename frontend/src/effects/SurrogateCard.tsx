// The ≈ card: opens on hovering a training mark and shows what training uses in place of the
// effect: the hard curve you see, the smooth stand-in, its slope, the equation and one sentence.
import { Fragment, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { EffectSpec } from "../protocol";
import { surrogateFor, type Surrogate } from "./surrogate";

const W = 276;
const H = 104;
const L = 2;
const R = W - 2;
const T = 6;
const B = H - 16;
const N = 300;

/** Single letters in italics, names of functions upright and a little heavier, operators spaced. */
function maths(text: string): ReactNode {
  return text.split(/([A-Za-zℓΣ]+[ₖ₁₂₃₄]?|[=−+·])/).map((t, i) => {
    if (!t) return null;
    if (/^[=−+·]$/.test(t)) return <span key={i} className="sg-op">{t}</span>;
    if (/^[A-Za-zℓ][ₖ₁₂₃₄]?$/.test(t)) return <i key={i}>{t}</i>;
    if (/^[A-Za-zΣ]/.test(t)) return <span key={i} className="sg-fn">{t}</span>;
    return <Fragment key={i}>{t}</Fragment>;
  });
}

function Plot({ s }: { s: Surrogate }) {
  const hard = s.hard!;
  const soft = s.soft!;
  const X = (v: number) => L + v * (R - L);
  const Y = (y: number) => B - y * (B - T);
  const vs = Array.from({ length: N + 1 }, (_, i) => i / N);
  const dv = 0.002;
  const slope = vs.map((v) => Math.abs(soft(Math.min(1, v + dv)) - soft(Math.max(0, v - dv))) / (2 * dv));
  const top = Math.max(1e-9, ...slope);
  const line = (f: (v: number) => number) => vs.map((v, i) => `${i ? "L" : "M"}${X(v).toFixed(1)},${Y(f(v)).toFixed(1)}`).join("");
  const area = `M${X(0)},${B}` + vs.map((v, i) => `L${X(v).toFixed(1)},${Y((slope[i] / top) * 0.9).toFixed(1)}`).join("") + `L${X(1)},${B}Z`;
  return (
    <svg width={W} height={H} className="sg-plot">
      <line className="sg-axis" x1={L} x2={R} y1={B + 0.5} y2={B + 0.5} />
      <path className="sg-slope" d={area} />
      <path className="sg-hard" d={line(hard)} />
      <path className="sg-soft" d={line(soft)} />
      {s.xlab?.map(([v, t, a], i) => (
        <text key={i} x={X(v)} y={H - 3} textAnchor={a === "left" ? "start" : a === "right" ? "end" : "middle"}>
          {t}
        </text>
      ))}
    </svg>
  );
}

export function SurrogateCard({ spec, params, at }: { spec: EffectSpec; params: Record<string, unknown>; at: DOMRect }) {
  const s = surrogateFor(spec.kind, params, spec.training);
  if (!s) return null;
  const width = 300;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, at.left - 28));
  const below = at.bottom + 8;
  const style = below + 300 > window.innerHeight ? { left, bottom: window.innerHeight - at.top + 8 } : { left, top: below };
  return createPortal(
    <div className="sg-card" style={style} role="tooltip">
      <div className="sg-head">
        <span className="sg-kind">{s.kind === "soft" ? "≈ Surrogate gradient" : "∅ Not trained"}</span>
        <span className="sg-name">{spec.label}</span>
      </div>
      {s.hard && s.soft && (
        <>
          <Plot s={s} />
          <div className="sg-legend">
            <i className="hard" />
            <span>
              <b>Hard step</b>: what you see
            </span>
            <i className="soft" />
            <span>
              <b>Smooth step</b>: what training uses
            </span>
            <i className="slope" />
            <span>
              <b>Its slope</b>: where training can push
            </span>
          </div>
        </>
      )}
      <div className="sg-eq">
        <span className="sg-row">{maths(s.eq)}</span>
        {s.key && <span className="sg-row">{maths(s.key)}</span>}
      </div>
      <p className="sg-say">{spec.training_note && s.kind === "skip" ? spec.training_note : s.say}</p>
    </div>,
    document.body,
  );
}
