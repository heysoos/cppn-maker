// One channel's curve, drawn and edited in place: input across, output up. Points are added by
// clicking, moved by dragging and removed by dragging them out or right-clicking; a selected point
// shows its two handles. The orange dots are the channel's exposure and contrast, dragged up and
// down. The other channels' curves are drawn faintly behind. Same maths as the engine (gl/curves.ts).
import { useEffect, useRef, useState } from "react";
import type { ColorAdjust, CurveChannel, CurvePoint } from "../protocol";
import {
  addPoint,
  channelFn,
  DEFAULT_POINTS,
  movePoint,
  removePoint,
  segment,
  setHandle,
  toggleCorner,
  tone,
  toneInverse,
} from "../gl/curves";
import { helpAttrs } from "../kit";
import { newGestureId } from "../state/store";

const W = 360;
const H = 150;
/** Room around the box so points and handles at its edges are drawn whole. */
const PAD = 7;
const HANDLE_AT = { e: 0.3, c: 0.8 };
const SEND_EVERY_MS = 40;
const COLOUR: Record<CurveChannel, string> = {
  all: "var(--c-ink)",
  r: "var(--c-chan-r)",
  g: "var(--c-chan-g)",
  b: "var(--c-chan-b)",
  a: "var(--c-chan-a)",
};

const HELP = {
  curve:
    "Input across, output up. Click to add a point and drag it; drag a point out of the box or right-click it to remove it; click a point to show its handles. The orange dots are Exposure and Contrast. Right-click the background to straighten this channel's curve.",
  node: "Drag to move. Drag out of the box or right-click to remove. Its two handles shape the bend. Double-click to switch between a sharp corner and a smooth bend.",
  tan: "Its direction is the slope through the point; its length is how far the curve keeps that slope. Pull it out for a rounder bend, push it in for a sharper one. Alt-drag to bend only this side.",
  exposure:
    "Exposure in stops: drag up to brighten. Same as the Exposure slider. Right-click resets it.",
  contrast:
    "Contrast: drag up to steepen the curve around mid grey. Same as the Contrast slider. Right-click resets it.",
};

type Props = {
  adjust: ColorAdjust;
  channel: CurveChannel;
  /** New points for this channel; null straightens it. */
  onPoints: (points: CurvePoint[] | null, gesture: string) => void;
  onTone: (
    patch: { exposure?: number; contrast?: number },
    gesture: string,
  ) => void;
};

type Drag =
  | { kind: "node"; i: number; out: boolean }
  | { kind: "tan"; i: number; side: "l" | "r" }
  | { kind: "e" | "c"; y0: number; v0: number };

export function CurveEditor({ adjust, channel, onPoints, onTone }: Props) {
  const box = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const gesture = useRef("");
  const lastSent = useRef(0);
  const timer = useRef(0);
  const pending = useRef<(() => void) | null>(null);
  const [local, setLocal] = useState<{
    points?: CurvePoint[];
    exposure?: number;
    contrast?: number;
  } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [outside, setOutside] = useState(false);
  useEffect(() => setSelected(null), [channel]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const own = adjust.curves?.[channel];
  const stored = own?.points?.length ? own.points : DEFAULT_POINTS;
  const points = local?.points ?? stored;
  const e =
    local?.exposure ??
    (channel === "all" ? adjust.exposure : (own?.exposure ?? 0));
  const c =
    local?.contrast ??
    (channel === "all" ? adjust.contrast : (own?.contrast ?? 0));
  // what is drawn: the adjustment as it will be once the drag is sent
  const shownAdjust: ColorAdjust =
    channel === "all"
      ? {
          ...adjust,
          exposure: e,
          contrast: c,
          curves: { ...adjust.curves, all: { points } },
        }
      : {
          ...adjust,
          curves: {
            ...adjust.curves,
            [channel]: { exposure: e, contrast: c, points },
          },
        };
  const f = channelFn(shownAdjust, channel);

  const flush = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    if (!pending.current) return;
    lastSent.current = Date.now();
    pending.current();
    pending.current = null;
  };
  const queue = (send: () => void) => {
    pending.current = send;
    const wait = SEND_EVERY_MS - (Date.now() - lastSent.current);
    if (wait <= 0) flush();
    else if (!timer.current) timer.current = window.setTimeout(flush, wait);
  };
  const sendPoints = (next: CurvePoint[] | null) => {
    setLocal((l) => ({ ...l, points: next ?? DEFAULT_POINTS }));
    queue(() => onPoints(next, gesture.current));
  };

  /** Pointer position in the box: u across (0..1), w up (0..1), unclamped. */
  const at = (ev: { clientX: number; clientY: number }) => {
    const svg = box.current!.getBoundingClientRect();
    const k = svg.width / (W + 2 * PAD); // pixels per viewBox unit
    const r = { left: svg.left + PAD * k, top: svg.top + PAD * k, width: W * k, height: H * k };
    return {
      u: (ev.clientX - r.left) / r.width,
      w: 1 - (ev.clientY - r.top) / r.height,
      px: ev.clientX - r.left,
      py: ev.clientY - r.top,
      r,
    };
  };
  const after = (u: number) => Math.min(1, Math.max(0, tone(u, e, c))); // where an input lands on the points' scale

  const begin = (ev: React.PointerEvent, d: Drag) => {
    ev.preventDefault();
    ev.stopPropagation();
    drag.current = d;
    gesture.current = newGestureId();
    box.current!.setPointerCapture(ev.pointerId);
  };

  const onDown = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (ev.button !== 0) return;
    const t = ev.target as SVGElement;
    const node = t.dataset.node;
    const tan = t.dataset.tan as "l" | "r" | undefined;
    const knob = t.dataset.knob as "e" | "c" | undefined;
    if (knob)
      return begin(ev, {
        kind: knob,
        y0: ev.clientY,
        v0: knob === "e" ? e : c,
      });
    if (tan && selected !== null)
      return begin(ev, { kind: "tan", i: selected, side: tan });
    if (node !== undefined) {
      setSelected(Number(node));
      return begin(ev, { kind: "node", i: Number(node), out: false });
    }
    const { u, w } = at(ev);
    const added = addPoint(points, after(u), w);
    setSelected(added.index);
    begin(ev, { kind: "node", i: added.index, out: false });
    sendPoints(added.points);
  };

  const onMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const { u, w, px, py, r } = at(ev);
    if (d.kind === "e" || d.kind === "c") {
      const dy = d.y0 - ev.clientY;
      const v =
        d.kind === "e"
          ? Math.min(3, Math.max(-3, d.v0 + dy / 40))
          : Math.min(1, Math.max(-1, d.v0 + dy / 80));
      setLocal((l) => ({
        ...l,
        [d.kind === "e" ? "exposure" : "contrast"]: v,
      }));
      queue(() =>
        onTone(
          d.kind === "e" ? { exposure: v } : { contrast: v },
          gesture.current,
        ),
      );
      return;
    }
    if (d.kind === "tan") {
      sendPoints(setHandle(points, d.i, d.side, after(u), w, ev.altKey));
      return;
    }
    if (d.kind !== "node") return;
    const out =
      points.length > 2 &&
      (px < -24 || py < -24 || px > r.width + 24 || py > r.height + 24);
    d.out = out;
    setOutside(out);
    if (!out) sendPoints(movePoint(points, d.i, after(u), w));
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === "node" && d.out) {
      const next = removePoint(points, d.i);
      setSelected(null);
      if (next) sendPoints(next);
    }
    setOutside(false);
    flush();
    setLocal(null);
  };

  const onContext = (ev: React.MouseEvent<SVGSVGElement>) => {
    ev.preventDefault();
    const t = ev.target as SVGElement;
    const id = newGestureId();
    if (t.dataset.knob)
      return onTone(
        t.dataset.knob === "e" ? { exposure: 0 } : { contrast: 0 },
        id,
      );
    if (t.dataset.node !== undefined) {
      const next = removePoint(points, Number(t.dataset.node));
      setSelected(null);
      if (next) onPoints(next, id);
      return;
    }
    setSelected(null);
    onPoints(null, id);
  };

  const onDouble = (ev: React.MouseEvent<SVGSVGElement>) => {
    const node = (ev.target as SVGElement).dataset.node;
    if (node !== undefined)
      onPoints(toggleCorner(points, Number(node)), newGestureId());
  };

  // drawing: X of a point is where its input lands before the tone
  const X = (x: number) => toneInverse(x, e, c) * W;
  const Y = (y: number) => (1 - y) * H;
  const path = (fn: (v: number) => number) => {
    let d = "";
    for (let k = 0; k <= 120; k++)
      d += `${k ? "L" : "M"}${((k / 120) * W).toFixed(1)} ${Y(fn(k / 120)).toFixed(1)}`;
    return d;
  };
  const others =
    channel === "a"
      ? []
      : (["all", "r", "g", "b"] as const).filter((k) => k !== channel);
  const sel = selected !== null && selected < points.length ? selected : null;

  return (
    <>
      <svg
        ref={box}
        className="kit-curve"
        viewBox={`${-PAD} ${-PAD} ${W + 2 * PAD} ${H + 2 * PAD}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onContextMenu={onContext}
        onDoubleClick={onDouble}
        {...helpAttrs("Tone curve", HELP.curve)}
      >
        <rect className="kit-curve-bg" width={W} height={H} />
        {[1, 2, 3].map((k) => (
          <g key={k} className="kit-curve-grid">
            <line x1={(W * k) / 4} x2={(W * k) / 4} y1={0} y2={H} />
            <line y1={(H * k) / 4} y2={(H * k) / 4} x1={0} x2={W} />
          </g>
        ))}
        <path className="kit-curve-diag" d={`M0 ${H} L${W} 0`} />
        {others.map((k) => (
          <path
            key={k}
            className="kit-curve-other"
            d={path(channelFn(adjust, k))}
            style={{ stroke: COLOUR[k] }}
          />
        ))}
        <path
          className="kit-curve-line"
          d={path(f)}
          style={{ stroke: COLOUR[channel] }}
          data-alpha={channel === "a" || undefined}
        />
        {(["e", "c"] as const).map((k) => (
          <g key={k} data-link={`col:${k}`}>
            <circle
              className="kit-curve-knob"
              data-knob={k}
              cx={HANDLE_AT[k] * W}
              cy={Y(f(HANDLE_AT[k]))}
              r={6}
              {...helpAttrs(
                k === "e" ? "Exposure" : "Contrast",
                k === "e" ? HELP.exposure : HELP.contrast,
              )}
            />
          </g>
        ))}
        {sel !== null &&
          (["l", "r"] as const).map((side) => {
            const p = points[sel];
            const nb = points[side === "l" ? sel - 1 : sel + 1];
            if (!nb) return null;
            const s = segment(side === "l" ? nb : p, side === "l" ? p : nb);
            const [hx, hy] = side === "l" ? [s[4], s[5]] : [s[2], s[3]];
            const corner = (side === "l" ? p[2] : p[3]) === 0;
            // a zero-length handle is drawn a little way out so it can be grabbed
            const dir = side === "l" ? -1 : 1;
            const gx = corner ? p[0] + dir * 0.06 * Math.abs(nb[0] - p[0]) : hx;
            const gy = corner
              ? p[1] +
                dir *
                  (side === "l" ? p[4] : p[5]) *
                  0.06 *
                  Math.abs(nb[0] - p[0])
              : hy;
            return (
              <g key={side}>
                <line
                  className="kit-curve-tanline"
                  x1={X(p[0])}
                  y1={Y(p[1])}
                  x2={X(gx)}
                  y2={Y(gy)}
                  data-corner={corner || undefined}
                />
                <circle
                  className="kit-curve-tan"
                  data-tan={side}
                  cx={X(gx)}
                  cy={Y(gy)}
                  r={4.5}
                  {...helpAttrs("Handle", HELP.tan)}
                />
              </g>
            );
          })}
        {points.map((p, i) => (
          <rect
            key={i}
            className="kit-curve-node"
            data-node={i}
            data-selected={i === sel || undefined}
            data-out={(outside && i === sel) || undefined}
            x={X(p[0]) - 4.5}
            y={Y(p[1]) - 4.5}
            width={9}
            height={9}
            {...helpAttrs("Tone curve point", HELP.node)}
          />
        ))}
      </svg>
      <p className="hint kit-curve-hint">{curveHint(points, sel)}</p>
    </>
  );
}

/** Where the selected point is, in the 0..255 numbers people know from photo editors. */
function curveHint(
  points: CurvePoint[] | undefined,
  selected: number | null,
): string {
  const p = selected !== null ? points?.[selected] : undefined;
  return p
    ? `Point: in ${Math.round(p[0] * 255)} → out ${Math.round(p[1] * 255)}. Drag its handles to shape the bend; double-click for a corner.`
    : "Across is the input, up is the output. Click the curve to add a point; drag one out of the box to remove it. The round dots are exposure (left) and contrast (right).";
}
