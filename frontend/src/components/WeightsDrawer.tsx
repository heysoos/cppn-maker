// The weights drawer under the canvas. On the left the network: every link, orange positive, blue
// negative. Drag a column name or a neuron up or down to scale all its weights (through zero, too);
// click a neuron to see its weights in and out as bars on the right, and drag those or its links.
// Three views: the weights, how far they moved (Δ), or how training pushes them (∇, recorded only
// while this view is on). Every edit is a command, one undo step per drag.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CPPNLayer } from "../protocol";
import { HoverScope } from "../kit/HoverScope";
import { helpAttrs } from "../kit/help";
import { newGestureId, selectedLayer, useApp } from "../state/store";
import { columnSizes, neuronLabel, type WeightLayer, type WeightsView } from "../weights/view";
import { allWeights, useWeights } from "../weights/useWeights";
import { rulerMax } from "../weights/draws";
import { bandNames, bandsOfColumn, decodeGrads, difference, gainAt, inkScale, linkShare, neuronShare, percentile, refLabel, smoothShares, spreadLabels, stack, type Grads } from "../weights/live";
import { Button } from "./controls";
import { CloseIcon, RateIcon, WeightsIcon } from "./icons";
import { rateAfterWheel, rateLabel, rateOf, type Rate } from "../weights/rates";
import { WeightsHistogram } from "./WeightsHistogram";
import { latestPoint, RestoreIcons, StatusChip } from "./WeightsStatus";

const HEIGHT_KEY = "cppn-maker.weights-height";
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

type Mode = "w" | "d" | "g";
type Neuron = { col: number; i?: number };
type Link = { l: number; i: number; j: number }; // band l, from neuron j of column l to neuron i of column l+1
/** An edit being dragged, shown at once while the engine catches up. */
type Draft = { kind: "gain"; col: number; i?: number; factor: number } | { kind: "link"; link: Link; value: number };

const sameLink = (a: Link | null, b: Link | null) => !!a && !!b && a.l === b.l && a.i === b.i && a.j === b.j;
const colName = (c: number, bands: number) => (c === 0 ? "Inputs" : c === bands ? "Out" : `Layer ${c}`);
const signed = (v: number) => (v >= 0 ? "+" : "") + (Math.abs(v) < 0.01 && v ? v.toExponential(1) : v.toFixed(2));

/** The weights with a dragged edit applied: a gain scales a column's (or a neuron's) weights in and out. */
function withDraft(layers: WeightLayer[], d: Draft | null): WeightLayer[] {
  if (!d) return layers;
  const out = layers.map((l) => ({ ...l, w: l.w.slice() }));
  if (d.kind === "link") {
    const l = out[d.link.l];
    l.w[d.link.i * l.cols + d.link.j] = d.value;
    return out;
  }
  const into = out[d.col - 1];
  if (into) for (let i = 0; i < into.rows; i++) if (d.i === undefined || d.i === i) for (let k = 0; k < into.cols; k++) into.w[i * into.cols + k] *= d.factor;
  const from = out[d.col];
  if (from) for (let j = 0; j < from.rows; j++) for (let k = 0; k < from.cols; k++) if (d.i === undefined || d.i === k) from.w[j * from.cols + k] *= d.factor;
  return out;
}

/** The engine's record of how training pushes each weight: recorded while the drawer is open, so
 * switching views keeps the history; read a few times a second while the ∇ view shows. */
function useGrads(layerId: string, on: boolean, running: boolean): Grads | null {
  const send = useApp((s) => s.send);
  const [grads, setGrads] = useState<Grads | null>(null);
  useEffect(() => {
    send({ type: "watch_grads", on: true });
    return () => send({ type: "watch_grads", on: false });
  }, [send]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const read = async () => {
      try {
        const r = await fetch(`/api/layers/${layerId}/grads`);
        const raw = r.ok ? await r.json() : null;
        if (live && raw) setGrads(decodeGrads(raw));
      } catch {
        // the status line says when the engine is unreachable
      }
    };
    read();
    const timer = running ? window.setInterval(read, 300) : 0;
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [layerId, on, running]);
  return grads;
}

function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

function paint(canvas: HTMLCanvasElement | null, w: number, h: number) {
  if (!canvas || !w || !h) return null;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}

type Geom = { xs: number[]; pos: [number, number][][] };
function geometry(sizes: number[], W: number, H: number): Geom {
  const n = sizes.length;
  const xs = sizes.map((_, c) => (n === 1 ? W / 2 : 48 + (c * (W - 96)) / (n - 1)));
  const top = 36;
  const bot = H - 14;
  const pos = sizes.map((size, c) => {
    const span = Math.min(bot - top, size * 22);
    const y0 = (top + bot) / 2 - span / 2;
    return Array.from({ length: size }, (_, i) => [xs[c], y0 + (size === 1 ? span / 2 : (i * span) / (size - 1))] as [number, number]);
  });
  return { xs, pos };
}

const radius = (size: number) => (size > 20 ? 3.5 : 5);

export function WeightsDrawer() {
  const open = useApp((s) => s.weightsOpen);
  const setOpen = useApp((s) => s.setWeightsOpen);
  const layer = useApp(selectedLayer);
  const training = useApp((s) => s.training?.status === "running" && s.training.layer === layer?.id);
  const [height, setHeight] = useState(() => Number(localStorage.getItem(HEIGHT_KEY)) || 280);
  if (!open) return null;
  const resize = (e: React.PointerEvent) => {
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    const bottom = handle.parentElement!.getBoundingClientRect().bottom;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const h = Math.round(Math.min(Math.max(bottom - ev.clientY, 160), window.innerHeight - 260));
      setHeight(h);
      localStorage.setItem(HEIGHT_KEY, String(h));
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  };
  return (
    <section className="weights-drawer" style={{ height }} data-training={training || undefined} aria-label="Weights">
      <div className="weights-resize" role="separator" aria-orientation="horizontal" {...helpAttrs("Weights height", "Drag to make the weights taller or shorter.", "Double-click puts it back")} onPointerDown={resize} onDoubleClick={() => (localStorage.removeItem(HEIGHT_KEY), setHeight(280))} />
      {layer?.kind === "cppn" ? (
        <DrawerBody key={layer.id} layer={layer} onClose={() => setOpen(false)} />
      ) : (
        <div className="weights-empty">
          <span>Select a network layer to see its weights.</span>
          <Button onClick={() => setOpen(false)} help="Closes the weights drawer.">
            <CloseIcon /> Close
          </Button>
        </div>
      )}
    </section>
  );
}

const VIEWS: { id: Mode; sym: string; name: string; help: string }[] = [
  { id: "w", sym: "", name: "Weights", help: "Every weight: orange above zero, blue below." },
  { id: "d", sym: "Δ", name: "Change", help: "How far each weight has moved: since training started, or since the last restore point." },
  { id: "g", sym: "∇", name: "Gradients", help: "How hard, and which way, training pushes each weight, before clipping." },
];

function DrawerBody({ layer, onClose }: { layer: CPPNLayer; onClose: () => void }) {
  const [dragging, setDragging] = useState(false);
  const view = useWeights(layer.id, dragging, true);
  const running = useApp((s) => s.training?.status === "running" && s.training.layer === layer.id);
  const mode = useApp((s) => s.weightsMode);
  const setMode = useApp((s) => s.setWeightsMode);
  const grads = useGrads(layer.id, mode === "g", running);
  const rates = layer.train?.rates ?? [];
  const [focus, setFocus] = useState<{ col: number; i: number } | null>(null);
  const [hover, setHover] = useState<Neuron | null>(null);
  const [hl, setHl] = useState<Link | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // a draft stays on the old weights until the engine's new ones arrive, so nothing jumps back
  useEffect(() => {
    if (!dragging) setDraft(null);
  }, [view, dragging]);
  const shownMode: Mode = mode === "d" && !view?.ref ? "w" : mode;
  const sizes = view ? columnSizes(view) : [];
  const shownFocus = focus && focus.col < sizes.length && focus.i < sizes[focus.col] ? focus : null;
  return (
    <HoverScope bodyClass="weights-body">
      <div className="weights-bar">
        <b className="weights-title">
          <WeightsIcon /> Weights · {layer.name}
        </b>
        {view && <StatusChip layer={layer} view={view} />}
        <span className="weights-views" role="group" aria-label="Show">
          {VIEWS.map((v) => {
            const off = v.id === "d" && !view?.ref;
            return (
              <button
                key={v.id}
                type="button"
                data-on={shownMode === v.id || undefined}
                disabled={off}
                onClick={() => setMode(v.id)}
                {...helpAttrs(v.name, off ? "Nothing to compare with yet: train or edit first." : v.help, v.id === "g" ? "Recorded while the drawer is open: training runs about 3% slower" : undefined)}
              >
                {v.sym && <i>{v.sym}</i>}
                {v.name}
              </button>
            );
          })}
        </span>
        <span className="neuron-gap" />
        {shownMode === "g" && <RatesChip layer={layer} rates={rates} />}
        {view && <RestoreIcons layer={layer} view={view} onClose={onClose} />}
        {!view && (
          <button type="button" className="restore-icon" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        )}
      </div>
      {view ? (
        <div className="weights-split">
          <Network layer={layer} rates={rates} view={view} mode={shownMode} grads={grads} focus={shownFocus} setFocus={setFocus} hover={hover} setHover={setHover} hl={hl} setHl={setHl} draft={draft} setDraft={setDraft} setDragging={setDragging} />
          <Side layer={layer} rates={rates} view={view} mode={shownMode} grads={grads} focus={shownFocus} setFocus={setFocus} hover={hover} hl={hl} setHl={setHl} draft={draft} setDraft={setDraft} setDragging={setDragging} running={running} />
        </div>
      ) : (
        <div className="weights-empty">Reading the weights…</div>
      )}
    </HoverScope>
  );
}

type Shared = {
  layer: CPPNLayer;
  rates: Rate[];
  view: WeightsView;
  mode: Mode;
  grads: Grads | null;
  focus: { col: number; i: number } | null;
  setFocus: (f: { col: number; i: number } | null) => void;
  hl: Link | null;
  setHl: (l: Link | null) => void;
  draft: Draft | null;
  setDraft: (d: Draft | null) => void;
  setDragging: (on: boolean) => void;
};

/** What the links show in each view: the weights, their change, or the push of training. */
function shownLayers(view: WeightsView, mode: Mode, grads: Grads | null, draft: Draft | null): WeightLayer[] {
  const now = withDraft(view.layers, draft);
  if (mode === "d" && view.ref) return difference(now, view.ref.layers);
  if (mode === "g") return grads?.layers ?? now.map((l) => ({ ...l, w: new Float32Array(l.w.length) }));
  return now;
}

/** Edits that every view shares: a gain drag, a single weight drag, a right-click restore. */
function useEdits(layer: CPPNLayer, view: WeightsView, setDraft: (d: Draft | null) => void, setDragging: (on: boolean) => void) {
  const sendCmd = useApp((s) => s.sendCmd);
  const gesture = useRef<string | null>(null);
  const begin = () => {
    if (!gesture.current) {
      gesture.current = newGestureId();
      setDragging(true);
    }
    return gesture.current;
  };
  const end = () => {
    gesture.current = null;
    setDragging(false);
  };
  const back = latestPoint(view);
  return {
    back,
    gain(col: number, i: number | undefined, factor: number) {
      const g = begin();
      setDraft({ kind: "gain", col, i, factor });
      sendCmd({ op: "scale_weights", id: layer.id, column: col, ...(i === undefined ? {} : { neuron: i }), factor }, g);
    },
    link(link: Link, value: number) {
      const g = begin();
      setDraft({ kind: "link", link, value });
      sendCmd({ op: "set_weights", id: layer.id, layer: link.l, neuron: link.i, input: link.j, value }, g);
    },
    end,
    /** Right-click: a column, a neuron (its weights in and out) or one weight back to the newest restore point. */
    restore(col: number, i?: number) {
      const g = newGestureId();
      const bands = view.layers.length;
      if (col - 1 >= 0) sendCmd({ op: "reset_weights", id: layer.id, to: back, layer: col - 1, ...(i === undefined ? {} : { neuron: i }) }, g);
      if (col < bands) {
        if (i === undefined) sendCmd({ op: "reset_weights", id: layer.id, to: back, layer: col }, g);
        else for (let j = 0; j < view.layers[col].rows; j++) sendCmd({ op: "reset_weights", id: layer.id, to: back, layer: col, neuron: j, input: i }, g);
      }
    },
    restoreLink(k: Link) {
      sendCmd({ op: "reset_weights", id: layer.id, to: back, layer: k.l, neuron: k.i, input: k.j });
    },
  };
}

type Target = { column: number; neuron?: number; input?: number };
const targetKey = (t: Target) => `${t.column}/${t.neuron ?? ""}/${t.input ?? ""}`;
const rateKind = (e: Rate | undefined) => (!e ? null : e.frozen ? "frozen" : e.scale > 1 ? "up" : "down");
const RATE_KEYS = "Scroll: learning rate · Alt-click: freeze · Right-click: reset";
const RATE_COLOUR = { frozen: "--c-frozen", up: "--c-rate-up", down: "--c-rate-down" } as const;

/** Learning-rate edits in the ∇ view: the wheel scales a rate (one undo step per run of notches), alt-click freezes, right-click resets. */
function useRateEdits(layer: CPPNLayer, rates: Rate[]) {
  const sendCmd = useApp((s) => s.sendCmd);
  const run = useRef<{ key: string; id: string; t: number; scale: number } | null>(null);
  return {
    wheel(t: Target, notches: number) {
      const key = targetKey(t);
      const now = performance.now();
      const r = run.current;
      const fresh = !r || r.key !== key || now - r.t > 700;
      const from = fresh ? (rateOf(rates, t.column, t.neuron, t.input)?.scale ?? 1) : r!.scale;
      const scale = rateAfterWheel(from, notches);
      run.current = { key, id: fresh ? newGestureId() : r!.id, t: now, scale };
      sendCmd({ op: "set_rate", id: layer.id, ...t, scale }, run.current.id);
    },
    freeze(t: Target) {
      sendCmd({ op: "set_rate", id: layer.id, ...t, frozen: !rateOf(rates, t.column, t.neuron, t.input)?.frozen });
    },
    reset(t: Target) {
      sendCmd({ op: "reset_rates", id: layer.id, ...t });
    },
  };
}

/** In the ∇ view, when rates were set by hand: how many, and a button that puts them all back. */
function RatesChip({ layer, rates }: { layer: CPPNLayer; rates: Rate[] }) {
  const sendCmd = useApp((s) => s.sendCmd);
  if (!rates.length) return <span className="rates-chip" data-none {...helpAttrs("Learning rates", "Each column, neuron and weight can train at its own rate.", RATE_KEYS)}><RateIcon /> Rates</span>;
  const frozen = rates.filter((e) => e.frozen).length;
  return (
    <span className="rates-chip" {...helpAttrs("Custom learning rates", `${rates.length} set by hand${frozen ? `, ${frozen} frozen` : ""}.`, RATE_KEYS)}>
      <RateIcon /> {rates.length} custom
      <button type="button" aria-label="Reset learning rates" onClick={() => sendCmd({ op: "reset_rates", id: layer.id })} {...helpAttrs("Reset learning rates", "Every column, neuron and weight back to the layer's rate, none frozen.", "Undo brings them back")}>
        <CloseIcon />
      </button>
    </span>
  );
}

function linksOf(f: { col: number; i: number }, sizes: number[]): (Link & { dir: "in" | "out" })[] {
  const out: (Link & { dir: "in" | "out" })[] = [];
  if (f.col > 0) for (let j = 0; j < sizes[f.col - 1]; j++) out.push({ l: f.col - 1, i: f.i, j, dir: "in" });
  if (f.col < sizes.length - 1) for (let i = 0; i < sizes[f.col + 1]; i++) out.push({ l: f.col, i, j: f.i, dir: "out" });
  return out;
}

function Network({ layer, rates, view, mode, grads, focus, setFocus, hover, setHover, hl, setHl, draft, setDraft, setDragging }: Shared & { hover: Neuron | null; setHover: (n: Neuron | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w: W, h: H } = useSize(box);
  const sizes = columnSizes(view);
  const bands = view.layers.length;
  const geom = geometry(sizes, W, H);
  const edits = useEdits(layer, view, setDraft, setDragging);
  const rateEdits = useRateEdits(layer, rates);
  const gainDrag = useRef<{ col: number; i?: number; y: number; moved: boolean } | null>(null);
  const linkDrag = useRef<{ link: Link; y: number; w0: number } | null>(null);
  const [dragCol, setDragCol] = useState<number | null>(null);
  const norm = useRef(0);
  const shown = shownLayers(view, mode, grads, draft);
  const now = withDraft(view.layers, draft);
  const nn = (c: number, i: number) => neuronLabel(view, c, i);

  useEffect(() => {
    const g = paint(canvas.current, W, H);
    if (!g) return;
    const [pos, neg, ink, dim, accent, edited] = ["--c-accent", "--c-series-2", "--c-ink", "--c-ink-dim", "--c-accent-strong", "--c-st-edited"].map(css);
    const rel = mode !== "w";
    let scale = 1;
    if (rel) {
      const all = allWeights({ ...view, layers: shown });
      scale = Math.max(1e-12, percentile(all, mode === "g" ? 0.98 : 0.95));
      if (mode === "g") scale = norm.current = norm.current ? norm.current * 0.92 + scale * 0.08 : scale;
    }
    const lit = focus ?? hover;
    const litOf = (l: number, i: number, j: number) => !lit || (lit.i === undefined ? lit.col === l || lit.col === l + 1 : (lit.col === l + 1 && lit.i === i) || (lit.col === l && lit.i === j));
    // with very many links, each neuron's eight strongest inputs, and every link of the lit neurons
    const total = shown.reduce((n, l) => n + l.w.length, 0);
    const few = total <= 6000;
    shown.forEach((L, l) => {
      const [a, b] = [geom.pos[l], geom.pos[l + 1]];
      const strokes: { j: number; i: number; colour: string; alpha: number; width: number; isHl: boolean }[] = [];
      let ink = 0;
      for (let i = 0; i < L.rows; i++) {
        let keep: Set<number> | null = null;
        if (!few) {
          const idx = Array.from({ length: L.cols }, (_, k) => k).sort((x, y) => Math.abs(L.w[i * L.cols + y]) - Math.abs(L.w[i * L.cols + x]));
          keep = new Set(idx.slice(0, 8));
        }
        for (let j = 0; j < L.cols; j++) {
          const w = L.w[i * L.cols + j];
          if (w === 0) continue;
          const on = litOf(l, i, j);
          if (keep && !keep.has(j) && !(lit && on)) continue;
          const isHl = sameLink(hl, { l, i, j });
          let alpha: number;
          let width: number;
          if (rel) {
            const s = Math.min(1, Math.abs(w) / scale);
            alpha = isHl ? 1 : (on ? (mode === "g" ? 0.85 : 0.9) : 0.05) * (0.04 + 0.96 * s * s);
            width = isHl ? 4 : mode === "g" ? 0.4 + 2.6 * s : 0.4 + 3 * s;
          } else {
            alpha = isHl ? 1 : (on ? 0.85 : 0.07) * Math.min(1, Math.abs(w) * 0.9 + 0.08);
            width = isHl ? Math.min(6, 2 + Math.abs(w) * 1.5) : Math.min(4, 0.4 + Math.abs(w) * 1.2);
          }
          ink += alpha * width * Math.hypot(b[i][0] - a[j][0], b[i][1] - a[j][1]);
          strokes.push({ j, i, colour: w < 0 ? neg : pos, alpha, width, isHl });
        }
      }
      // with nothing picked, dense bands fade so their links cover about the same share of the area
      const fade = lit ? 1 : inkScale(ink, Math.max(1, (geom.xs[l + 1] - geom.xs[l]) * H));
      for (const st of strokes) {
        g.strokeStyle = st.colour;
        g.globalAlpha = st.isHl ? 1 : st.alpha * fade;
        g.lineWidth = st.width;
        g.beginPath();
        g.moveTo(a[st.j][0], a[st.j][1]);
        g.lineTo(b[st.i][0], b[st.i][1]);
        g.stroke();
      }
    });
    g.globalAlpha = 1;
    // a column's gain while it is dragged: a capsule round the column, wider as the gain grows
    if (draft?.kind === "gain" && draft.i === undefined) {
      const col = geom.pos[draft.col];
      const x = col[0][0];
      const y0 = col[0][1];
      const y1 = col[col.length - 1][1];
      const hw = Math.min(22, Math.max(5, 9 * Math.abs(draft.factor)));
      g.strokeStyle = edited;
      g.lineWidth = 2;
      g.setLineDash(draft.factor < 0 ? [4, 3] : []);
      g.beginPath();
      g.roundRect(x - hw, y0 - hw, hw * 2, y1 - y0 + hw * 2, hw);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = edited;
      g.font = "700 12px system-ui";
      g.textAlign = "center";
      g.fillText(`×${draft.factor.toFixed(2)}`, x, y1 + hw + 14);
    }
    geom.pos.forEach((col, c) =>
      col.forEach(([x, y], i) => {
        const rr = radius(sizes[c]);
        const isHover = hover && hover.col === c && (hover.i === undefined || hover.i === i);
        const isFocus = focus && focus.col === c && focus.i === i;
        g.fillStyle = isHover || isFocus ? ink : dim;
        g.beginPath();
        g.arc(x, y, isFocus ? rr + 2 : rr, 0, 7);
        g.fill();
        if (isFocus) {
          g.strokeStyle = accent;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(x, y, rr + 5, 0, 7);
          g.stroke();
        }
        // a neuron's gain while it is dragged: a ring, larger as the gain grows, dashed below zero
        if (draft?.kind === "gain" && draft.col === c && draft.i === i) {
          g.strokeStyle = edited;
          g.lineWidth = 2;
          g.setLineDash(draft.factor < 0 ? [3, 3] : []);
          g.beginPath();
          g.arc(x, y, rr * Math.min(2.4, Math.max(0.6, Math.abs(draft.factor))) + 3, 0, 7);
          g.stroke();
          g.setLineDash([]);
          g.font = "700 11px system-ui";
          g.fillStyle = edited;
          g.textAlign = "left";
          g.fillText(`×${draft.factor.toFixed(2)}`, x + rr * 2.4 + 6, y - 5);
        }
        const named = c === 0 || c === bands;
        const room = col.length < 2 || col[1][1] - col[0][1] >= 11;
        if (named && room) {
          g.fillStyle = dim;
          g.font = "12px system-ui";
          g.textAlign = c === 0 ? "right" : "left";
          g.fillText(nn(c, i).slice(0, 8), x + (c === 0 ? -10 : 10), y + 4);
        }
      }),
    );
    if (mode === "g") {
      // rates set by hand: a column's tinted strip, a neuron's ring (filled when frozen), a weight's diamond
      for (const e of rates) {
        const kind = rateKind(e)!;
        const colour = css(RATE_COLOUR[kind]);
        const col = geom.pos[e.column];
        if (!col) continue;
        if (e.neuron === null || e.neuron === undefined) {
          const x = geom.xs[e.column];
          g.globalAlpha = 0.16;
          g.fillStyle = colour;
          g.beginPath();
          g.roundRect(x - 13, col[0][1] - 13, 26, col[col.length - 1][1] - col[0][1] + 26, 13);
          g.fill();
          g.globalAlpha = 1;
          g.strokeStyle = colour;
          g.lineWidth = 1.5;
          g.setLineDash(kind === "frozen" ? [3, 3] : []);
          g.stroke();
          g.setLineDash([]);
        } else if (e.input === null || e.input === undefined) {
          const p = col[e.neuron];
          if (!p) continue;
          const rr = radius(sizes[e.column]);
          g.strokeStyle = colour;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(p[0], p[1], rr + 3.5, 0, 7);
          g.stroke();
          if (kind === "frozen") {
            g.fillStyle = colour;
            g.beginPath();
            g.arc(p[0], p[1], rr, 0, 7);
            g.fill();
          }
          if (hover?.col === e.column && hover.i === e.neuron) {
            g.font = "700 11px system-ui";
            g.fillStyle = colour;
            g.textAlign = "left";
            g.fillText(rateLabel(e), p[0] + rr + 8, p[1] - 6);
          }
        } else {
          const a = geom.pos[e.column - 1]?.[e.input];
          const b = col[e.neuron];
          if (!a || !b) continue;
          const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          g.fillStyle = colour;
          g.beginPath();
          g.moveTo(mx, my - 5);
          g.lineTo(mx + 5, my);
          g.lineTo(mx, my + 5);
          g.lineTo(mx - 5, my);
          g.closePath();
          g.fill();
          if (sameLink(hl, { l: e.column - 1, i: e.neuron, j: e.input })) {
            g.font = "700 11px system-ui";
            g.textAlign = "center";
            g.fillText(rateLabel(e), mx, my - 16);
          }
        }
      }
    }
    if (hl) {
      const L = shown[hl.l];
      const v = L.w[hl.i * L.cols + hl.j];
      const a = geom.pos[hl.l][hl.j];
      const b = geom.pos[hl.l + 1][hl.i];
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      const t = (mode === "d" ? "Δ " : mode === "g" ? "∇ " : "") + signed(v);
      g.font = "700 13px system-ui";
      const tw = g.measureText(t).width;
      g.fillStyle = css("--c-scrim");
      g.fillRect(mx - tw / 2 - 5, my - 11, tw + 10, 20);
      g.fillStyle = ink;
      g.textAlign = "center";
      g.fillText(t, mx, my + 4);
    }
    if (hover && hover.i === undefined) {
      const x = geom.xs[hover.col];
      const grd = g.createLinearGradient(x - 22, 0, x + 22, 0);
      grd.addColorStop(0, "transparent");
      grd.addColorStop(0.5, css("--c-glow"));
      grd.addColorStop(1, "transparent");
      g.fillStyle = grd;
      g.fillRect(x - 22, 30, 44, H - 36);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, mode, grads, focus, hover, hl, draft, rates, W, H]);

  const at = (e: React.PointerEvent | React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const neuronAt = (x: number, y: number): { col: number; i: number } | null => {
    let best: { col: number; i: number } | null = null;
    let bd = 100;
    geom.pos.forEach((col, c) =>
      col.forEach(([px, py], i) => {
        const d = (px - x) ** 2 + (py - y) ** 2;
        if (d < bd) [bd, best] = [d, { col: c, i }];
      }),
    );
    return best;
  };
  const linkAt = (x: number, y: number): Link | null => {
    if (!focus) return null;
    let best: Link | null = null;
    let bd = 36;
    for (const k of linksOf(focus, sizes)) {
      const a = geom.pos[k.l][k.j];
      const b = geom.pos[k.l + 1][k.i];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(0.06, Math.min(0.94, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
      const d = (a[0] + t * dx - x) ** 2 + (a[1] + t * dy - y) ** 2;
      if (d < bd) [bd, best] = [d, { l: k.l, i: k.i, j: k.j }];
    }
    return best;
  };
  const weightOf = (k: Link) => now[k.l].w[k.i * now[k.l].cols + k.j];
  const canEdit = mode !== "g";
  /** What a rate edit at this point acts on: a neuron (not an input) or a picked neuron's weight. */
  const targetAt = (x: number, y: number): Target | null => {
    const n = neuronAt(x, y);
    if (n) return n.col > 0 ? { column: n.col, neuron: n.i } : null;
    const k = linkAt(x, y);
    return k ? { column: k.l + 1, neuron: k.i, input: k.j } : null;
  };
  // the wheel sets learning rates in the ∇ view (a native listener: React's wheel events cannot stop the page scrolling)
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    if (mode !== "g") return;
    const head = (e.target as HTMLElement).closest<HTMLElement>("[data-col]");
    const r = canvas.current!.getBoundingClientRect();
    const t: Target | null = head ? (Number(head.dataset.col) > 0 ? { column: Number(head.dataset.col) } : null) : targetAt(e.clientX - r.left, e.clientY - r.top);
    if (!t) return;
    e.preventDefault();
    rateEdits.wheel(t, Math.max(-3, Math.min(3, e.deltaY / 100)));
  };
  useEffect(() => {
    const el = box.current!;
    const on = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);
  const gradHelp = RATE_KEYS;

  return (
    <div className="weights-net" ref={box}>
      <canvas
        ref={canvas}
        style={{ width: W, height: H }}
        {...(mode === "g"
          ? helpAttrs("Network", "How hard training pushes each weight. Click a neuron to reach its weights.", gradHelp)
          : helpAttrs("Network", "Every weight, orange above zero, blue below. Drag a neuron to scale its weights; click it to edit them one by one.", `Right-click goes back to the ${latestPoint(view)} weights`))}
        onPointerMove={(e) => {
          const [x, y] = at(e);
          const ld = linkDrag.current;
          if (ld) {
            edits.link(ld.link, +(ld.w0 - (e.clientY - ld.y) / 40).toFixed(3));
            return;
          }
          const gd = gainDrag.current;
          if (gd) {
            if (Math.abs(e.clientY - gd.y) > 3) gd.moved = true;
            if (gd.moved) edits.gain(gd.col, gd.i, gainAt(e.clientY - gd.y));
            return;
          }
          const n = neuronAt(x, y);
          const k = n ? null : linkAt(x, y);
          if (n?.col !== hover?.col || n?.i !== hover?.i) setHover(n);
          if (!sameLink(k, hl)) setHl(k);
          e.currentTarget.style.cursor = n || k ? "ns-resize" : "default";
        }}
        onPointerLeave={() => {
          if (gainDrag.current || linkDrag.current) return;
          setHover(null);
          setHl(null);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const [x, y] = at(e);
          if (e.altKey && mode === "g") {
            const t = targetAt(x, y);
            if (t) rateEdits.freeze(t);
            return;
          }
          const n = neuronAt(x, y);
          if (n) {
            e.currentTarget.setPointerCapture(e.pointerId);
            gainDrag.current = { ...n, y: e.clientY, moved: false };
            return;
          }
          const k = linkAt(x, y);
          if (k && canEdit) {
            e.currentTarget.setPointerCapture(e.pointerId);
            linkDrag.current = { link: k, y: e.clientY, w0: weightOf(k) };
            setHl(k);
            return;
          }
          if (focus) setFocus(null); // a click on nothing lets the neuron go
        }}
        onPointerUp={() => {
          if (linkDrag.current) {
            linkDrag.current = null;
            edits.end();
            return;
          }
          const d = gainDrag.current;
          if (!d) return;
          gainDrag.current = null;
          if (d.moved) edits.end();
          else if (d.i !== undefined) setFocus(focus && focus.col === d.col && focus.i === d.i ? null : { col: d.col, i: d.i });
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const [x, y] = at(e);
          if (mode === "g") {
            const t = targetAt(x, y);
            if (t) rateEdits.reset(t);
            return;
          }
          const n = neuronAt(x, y);
          if (n) return edits.restore(n.col, n.i);
          const k = linkAt(x, y);
          if (k) edits.restoreLink(k);
        }}
      />
      {geom.xs.map((x, c) => (
        <div
          key={c}
          className="weights-col-head"
          style={{ left: x }}
          data-col={c}
          data-drag={dragCol === c || undefined}
          {...(mode === "g" && c > 0 ? helpAttrs(`${colName(c, bands)} learning rate`, "The rate of this column's incoming weights and biases, relative to the layer's.", gradHelp) : helpAttrs(`${colName(c, bands)} gain`, `Drag up or down: every weight into and out of ${c === 0 ? "the inputs" : c === bands ? "the outputs" : "this layer"} scales together, through zero.`, `Right-click goes back to the ${latestPoint(view)} weights`))}
          onPointerEnter={() => !gainDrag.current && setHover({ col: c })}
          onPointerLeave={() => !gainDrag.current && setHover(null)}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (e.altKey && mode === "g") {
              if (c > 0) rateEdits.freeze({ column: c });
              return;
            }
            e.currentTarget.setPointerCapture(e.pointerId);
            gainDrag.current = { col: c, y: e.clientY, moved: true };
            setDragCol(c);
          }}
          onPointerMove={(e) => {
            const d = gainDrag.current;
            if (d && d.i === undefined && d.col === c) edits.gain(c, undefined, gainAt(e.clientY - d.y));
          }}
          onPointerUp={() => {
            if (!gainDrag.current) return;
            gainDrag.current = null;
            setDragCol(null);
            edits.end();
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            if (mode !== "g") edits.restore(c);
            else if (c > 0) rateEdits.reset({ column: c });
          }}
        >
          {colName(c, bands)}
          {mode === "g" && <ColumnRate rate={rateOf(rates, c)} />}
        </div>
      ))}
    </div>
  );
}

function ColumnRate({ rate }: { rate: Rate | undefined }) {
  if (!rate) return null;
  return (
    <i className="rate-tag" data-kind={rateKind(rate)}>
      {rateLabel(rate)}
    </i>
  );
}

function Side(props: Shared & { hover: Neuron | null; running: boolean }) {
  const { view, mode, grads, focus, hover, hl, draft, running } = props;
  if (focus) return <NeuronPanel {...props} focus={focus} />;
  const now = withDraft(view.layers, draft);
  if (mode === "g") {
    return (
      <div className="weights-side">
        <ShareStream grads={grads} bands={view.layers.length} hover={hover} hl={hl} running={running} who={hover?.i !== undefined ? neuronLabel(view, hover.col, hover.i) : hl ? "weight" : ""} />
      </div>
    );
  }
  if (mode === "d" && view.ref) {
    const delta = allWeights({ ...view, layers: difference(now, view.ref.layers) });
    return (
      <div className="weights-side">
        <div className="weights-side-fill" {...helpAttrs("Change", "How far each weight has moved. The ruler grows with the largest change.")}>
          <WeightsHistogram values={delta} ruler="grow" title={`Δ ${refLabel(view.ref.name)}`} className="weights-hist weights-hist-fill" />
        </div>
      </div>
    );
  }
  const values = allWeights({ ...view, layers: now });
  return (
    <div className="weights-side">
      <div {...helpAttrs("Weights now", "Every weight in this network, blue below zero, orange above.")}>
        <WeightsHistogram values={values} ruler={rulerMax(props.layer.net)} title={`${values.length.toLocaleString()} weights`} />
      </div>
    </div>
  );
}

/** Each band's share of the gradient over the last steps, stacked; pointing at the network lights its part. */
function ShareStream({ grads, bands, hover, hl, running, who }: { grads: Grads | null; bands: number; hover: Neuron | null; hl: Link | null; running: boolean; who: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w: W, h: H } = useSize(box);
  useEffect(() => {
    const g = paint(canvas.current, W, H);
    if (!g) return;
    const [ink, dim, faint, line] = ["--c-ink", "--c-ink-dim", "--c-ink-faint", "--c-line"].map(css);
    g.font = "600 12px system-ui";
    g.textAlign = "left";
    g.fillStyle = ink;
    g.fillText("Gradient share by layer", 12, 18);
    if (!grads || !grads.shares.length) {
      g.fillStyle = faint;
      g.font = "12px system-ui";
      g.textAlign = "center";
      g.fillText(running ? "Recording…" : "Not training", W / 2, H / 2 + 10);
      return;
    }
    const names = bandNames(bands);
    const hs = smoothShares(grads.shares);
    const n = hs.length;
    const pad = { l: 40, r: 92, t: 32, b: 40 };
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const X = (k: number) => pad.l + ((k + 300 - n) / 299) * iw;
    const Y = (v: number) => pad.t + ih - v * ih;
    const stacks = hs.map(stack);
    const outline = hover && hover.i === undefined ? bandsOfColumn(hover.col, bands) : [];
    const part: Record<number, number> = hover && hover.i !== undefined ? neuronShare(grads.layers, hover.col, hover.i) : hl ? { [hl.l]: linkShare(grads.layers, hl.l, hl.i, hl.j) } : {};
    const dimmed = outline.length > 0 || Object.keys(part).length > 0;
    const band = (lo: (k: number) => number, hi: (k: number) => number) => {
      g.beginPath();
      for (let k = 0; k < n; k++) (k ? g.lineTo : g.moveTo).call(g, X(k), Y(hi(k)));
      for (let k = n - 1; k >= 0; k--) g.lineTo(X(k), Y(lo(k)));
      g.closePath();
    };
    const last = stacks[n - 1];
    const labelYs = spreadLabels(last.map(([lo, hi]) => Y((lo + hi) / 2) + 4), 13, pad.t + 8, pad.t + ih + 4);
    for (let l = 0; l < bands; l++) {
      const colour = css(`--c-band-${(l % 4) + 1}`);
      const lo = (k: number) => stacks[k][l][0];
      const hi = (k: number) => stacks[k][l][1];
      const frac = part[l];
      const lit = outline.includes(l);
      g.fillStyle = colour;
      if (dimmed && !lit) {
        // the rest step back: grey and faint, so the lit part stands out in so little room
        g.filter = "saturate(0.15)";
        g.globalAlpha = frac !== undefined ? 0.4 : 0.22;
      } else {
        g.globalAlpha = 0.85;
      }
      if (lit) {
        g.globalAlpha = 1;
        g.shadowColor = colour;
        g.shadowBlur = 14;
      }
      band(lo, hi);
      g.fill();
      g.filter = "none";
      g.shadowBlur = 0;
      if (lit) {
        g.strokeStyle = ink;
        g.lineWidth = 1.5;
        g.stroke();
      }
      if (frac !== undefined) {
        // the pointed neuron's (or weight's) part of this band, lit along its bottom
        g.globalAlpha = 1;
        g.fillStyle = colour;
        g.shadowColor = colour;
        g.shadowBlur = 14;
        band(lo, (k) => lo(k) + (hi(k) - lo(k)) * frac);
        g.fill();
        g.shadowBlur = 0;
        g.strokeStyle = ink;
        g.lineWidth = 1;
        g.stroke();
      }
      g.globalAlpha = 1;
      g.fillStyle = frac !== undefined || lit ? ink : dimmed ? faint : dim;
      g.font = frac !== undefined || lit ? "600 11.5px system-ui" : "11.5px system-ui";
      g.textAlign = "left";
      const label = frac !== undefined ? `${who} ${Math.round(frac * 100)}%` : `${names[l]} ${Math.round((last[l][1] - last[l][0]) * 100)}%`;
      g.fillText(label, pad.l + iw + 6, labelYs[l]);
    }
    g.strokeStyle = line;
    g.lineWidth = 1;
    g.strokeRect(pad.l + 0.5, pad.t + 0.5, iw, ih);
    g.fillStyle = faint;
    g.font = "11px system-ui";
    g.textAlign = "right";
    g.fillText("100%", pad.l - 5, pad.t + 8);
    g.fillText("0%", pad.l - 5, pad.t + ih);
    g.textAlign = "left";
    g.fillText("300 steps ago", pad.l, pad.t + ih + 14);
    g.textAlign = "right";
    g.fillText("now", pad.l + iw, pad.t + ih + 14);
    g.textAlign = "left";
    g.fillText(`Clipped ${grads.clipped} / ${grads.of} steps`, 12, H - 8);
  }, [grads, bands, hover, hl, running, who, W, H]);
  return (
    <div className="weights-side-fill" ref={box} {...helpAttrs("Gradient share by layer", "Each layer's share of the gradient, smoothed over the last 300 steps.", "Point at a column, neuron or weight to light its part")}>
      <canvas ref={canvas} style={{ width: W, height: H }} />
    </div>
  );
}

/** The picked neuron: its weights in and out as bars from a centre line, rows shrinking to fit. */
function NeuronPanel({ layer, view, mode, grads, focus, setFocus, hl, setHl, draft, setDraft, setDragging }: Shared & { focus: { col: number; i: number } }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w: W, h: H } = useSize(box);
  const sizes = columnSizes(view);
  const bands = view.layers.length;
  const edits = useEdits(layer, view, setDraft, setDragging);
  const items = useRef<{ k: Link; hit: (x: number, y: number) => boolean }[]>([]);
  const drag = useRef<{ link: Link; y: number; w0: number } | null>(null);
  const shown = shownLayers(view, mode, grads, draft);
  const now = withDraft(view.layers, draft);
  const val = (k: Link, ls = shown) => ls[k.l].w[k.i * ls[k.l].cols + k.j];
  const nn = (c: number, i: number) => neuronLabel(view, c, i);
  const ks = linksOf(focus, sizes);
  const ins = ks.filter((k) => k.dir === "in");
  const outs = ks.filter((k) => k.dir === "out");
  const canEdit = mode !== "g";

  useEffect(() => {
    const g = paint(canvas.current, W, H);
    if (!g) return;
    const [pos, neg, dim, faint, line, ink] = ["--c-accent", "--c-series-2", "--c-ink-dim", "--c-ink-faint", "--c-line", "--c-ink"].map(css);
    const mags = ks.map((k) => Math.abs(val(k))).sort((a, b) => a - b);
    const m = Math.max(mode === "w" ? 0.5 : 1e-9, mags[Math.floor((mags.length - 1) * 0.9)] ?? 0); // one huge weight does not shrink the rest
    items.current = [];
    const groups = ([[ins, `IN · ${ins.length} from ${colName(focus.col - 1, bands)}`], [outs, `OUT · ${outs.length} to ${colName(focus.col + 1, bands)}`]] as const).filter(([a]) => a.length);
    const gw = (W - (groups.length - 1) * 12) / groups.length;
    groups.forEach(([arr, title], gi) => {
      const x0 = gi * (gw + 12);
      const top = 16;
      const rh = Math.max(2, Math.min(16, (H - top - 2) / arr.length));
      const cx = x0 + gw / 2 + (rh >= 10 ? 14 : 0);
      const half = gw / 2 - (rh >= 10 ? 16 : 2);
      g.font = "600 11.5px system-ui";
      g.fillStyle = faint;
      g.textAlign = "left";
      g.fillText(title, x0, 11);
      g.strokeStyle = line;
      g.beginPath();
      g.moveTo(cx + 0.5, top);
      g.lineTo(cx + 0.5, top + rh * arr.length);
      g.stroke();
      arr.forEach((k, r) => {
        const v = val(k);
        const y = top + r * rh;
        const len = Math.min(1, Math.abs(v) / m) * half;
        const on = sameLink(k, hl);
        if (on) {
          g.fillStyle = ink;
          g.globalAlpha = 0.08;
          g.fillRect(x0, y, gw, rh);
        }
        g.fillStyle = v < 0 ? neg : pos;
        g.globalAlpha = on ? 1 : 0.85;
        g.fillRect(v < 0 ? cx - len : cx, y + (rh > 3 ? 1 : 0), Math.max(1, len), Math.max(1, rh - (rh > 3 ? 2 : 0)));
        g.globalAlpha = 1;
        if (rh >= 10) {
          g.font = "11px system-ui";
          g.fillStyle = dim;
          g.fillText(k.dir === "in" ? nn(k.l, k.j) : nn(k.l + 1, k.i), x0, y + rh - 3);
        }
        items.current.push({ k, hit: (x, yy) => x >= x0 && x <= x0 + gw && yy >= y && yy < y + rh });
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, mode, grads, focus, hl, draft, W, H]);

  const hitAt = (e: React.PointerEvent | React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return items.current.find((it) => it.hit(x, y))?.k ?? null;
  };
  const read = hl && ks.some((k) => sameLink(k, hl)) ? hl : null;
  const v = read ? val(read) : 0;
  return (
    <div className="weights-side">
      <div className="weights-nhead">
        <b>
          {colName(focus.col, bands)} · {nn(focus.col, focus.i)}
        </b>
        <span className="neuron-gap" />
        <button type="button" className="weights-x" aria-label="Let go" onClick={() => setFocus(null)} {...helpAttrs("Let go", "Back to the whole network.")}>
          <CloseIcon />
        </button>
      </div>
      <div className="weights-side-fill" ref={box} {...helpAttrs("Weights in and out", canEdit ? "Drag a bar up or down to change that weight." : "How hard training pushes each weight in and out.", canEdit ? `Right-click goes back to the ${latestPoint(view)} weight` : undefined)}>
        <canvas
          ref={canvas}
          style={{ width: W, height: H }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) return edits.link(d.link, +(d.w0 - (e.clientY - d.y) / 40).toFixed(3));
            const k = hitAt(e);
            if (!sameLink(k, hl)) setHl(k);
            e.currentTarget.style.cursor = k && canEdit ? "ns-resize" : "default";
          }}
          onPointerLeave={() => !drag.current && setHl(null)}
          onPointerDown={(e) => {
            if (e.button !== 0 || !canEdit) return;
            const k = hitAt(e);
            if (!k) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { link: k, y: e.clientY, w0: val(k, now) };
          }}
          onPointerUp={() => {
            if (!drag.current) return;
            drag.current = null;
            edits.end();
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            const k = hitAt(e);
            if (k) edits.restoreLink(k);
          }}
        />
      </div>
      <div className="weights-nread">
        {read && (
          <>
            <b>
              {nn(read.l, read.j)} → {nn(read.l + 1, read.i)}
            </b>{" "}
            <span data-sign={v < 0 ? "neg" : "pos"}>{(mode === "d" ? "Δ " : mode === "g" ? "∇ " : "") + signed(v)}</span>
          </>
        )}
      </div>
    </div>
  );
}
