import { useEffect, useState } from "react";
import { fadeAt, fadeSpan } from "./fadeMath";
import { helpAttrs } from "./help";

/** A picture from the engine over the transparency checks. While a new one is on its way the last
 * one stays, so dragging a slider never blanks it. */
export function CheckedPicture({ src, aspect, width, help, link }: { src: string | null; aspect: number; width: number; help: string; link?: string }) {
  const [shown, setShown] = useState<string | null>(null);
  const [wanted, setWanted] = useState<string | null>(src);
  useEffect(() => {
    const t = setTimeout(() => setWanted(src), 150); // a drag asks once it pauses
    return () => clearTimeout(t);
  }, [src]);
  return (
    <div className="kit-checked" style={{ width, height: Math.round(width / aspect) }} {...helpAttrs("Preview", help)} data-link={link}>
      {shown && <img src={shown} alt="" />}
      {wanted && wanted !== shown && <img className="kit-checked-next" src={wanted} alt="" onLoad={() => setShown(wanted)} onError={() => setShown(null)} />}
      {!shown && !wanted && <span className="kit-checked-empty">No picture yet</span>}
    </div>
  );
}

const W = 240;
const H = 64;
const TOP = 8;
const BASE = 46;

/** The fade across the target's outline: how opaque the layer is asked to be, from inside the
 * target (left) out into the empty canvas (right). The bracket is the feather, the tick the edge. */
export function FadeProfile({ feather, edge }: { feather: number; edge: number }) {
  const [lo, hi] = fadeSpan(feather, edge);
  const x = (d: number) => ((d - lo) / (hi - lo)) * W;
  const y = (a: number) => BASE - a * (BASE - TOP);
  const steps = 64;
  let line = "";
  for (let i = 0; i <= steps; i++) {
    const d = lo + ((hi - lo) * i) / steps;
    line += `${i ? "L" : "M"}${x(d).toFixed(1)},${y(fadeAt(d, feather, edge)).toFixed(1)}`;
  }
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <svg className="kit-fade" viewBox={`0 0 ${W} ${H}`} width="100%" {...helpAttrs("The fade", "How opaque the layer is trained to be, from inside the target (left) to the empty canvas (right). Widths are shares of the canvas height.")}>
      <rect className="kit-fade-target" x={0} y={TOP} width={x(0)} height={BASE - TOP} />
      <path className="kit-fade-area" d={`${line}L${W},${BASE}L0,${BASE}Z`} />
      <path className="kit-fade-line" d={line} />
      <line className="kit-fade-outline" x1={x(0)} x2={x(0)} y1={TOP - 4} y2={BASE} />
      <text className="kit-fade-label" x={x(0) - 3} y={BASE - 4} textAnchor="end">
        target
      </text>
      <g data-link="fade:feather" {...helpAttrs("Feather", `The fade is ${pct(feather)} of the canvas height wide.`)}>
        <path className="kit-fade-mark" d={`M${x(edge)},${BASE + 6}v4H${x(edge + feather)}v-4`} />
        <text className="kit-fade-label" x={(x(edge) + x(edge + feather)) / 2} y={H - 2} textAnchor="middle">
          feather {pct(feather)}
        </text>
      </g>
      <g data-link="fade:edge" {...helpAttrs("Shift edge", edge === 0 ? "The fade starts at the target's outline." : `The fade starts ${pct(Math.abs(edge))} of the canvas height ${edge > 0 ? "outside" : "inside"} the outline.`)}>
        <line className="kit-fade-mark" x1={x(edge)} x2={x(edge)} y1={TOP} y2={BASE + 4} />
        <circle className="kit-fade-dot" cx={x(edge)} cy={TOP} r={3} />
      </g>
    </svg>
  );
}
