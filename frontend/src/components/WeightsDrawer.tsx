// The weights drawer under the canvas: the selected network drawn as links on the left (each neuron
// wired to its three strongest inputs), the picked neuron's incoming weights as bars on the right.
// Every edit is a command (set_weights, reset_weights), one undo step per drag.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CPPNLayer } from "../protocol";
import { HoverScope } from "../kit/HoverScope";
import { helpAttrs } from "../kit/help";
import { newGestureId, selectedLayer, useApp } from "../state/store";
import { barRange, columnSizes, decode, hit, layout, neuronLabel, topInputs, weight, type Column, type WeightsView } from "../weights/view";
import { Button } from "./controls";
import { CloseIcon, OriginalIcon, SnapBackIcon, StepIcon, WeightsIcon, ZeroIcon } from "./icons";

const HEIGHT_KEY = "cppn-maker.weights-height";
type Pick = { column: number; index: number };

/** The layer's weights, fetched again when its picture changes (at most a few times a second). */
function useWeights(layer: CPPNLayer, paused: boolean): WeightsView | null {
  const key = useApp((s) => s.renderKeys[layer.id]);
  const [view, setView] = useState<WeightsView | null>(null);
  const last = useRef(0);
  useEffect(() => setView(null), [layer.id]);
  useEffect(() => {
    if (paused) return;
    let live = true;
    const wait = Math.max(0, last.current + 400 - Date.now());
    const timer = window.setTimeout(async () => {
      last.current = Date.now();
      try {
        const response = await fetch(`/api/layers/${layer.id}/weights`);
        if (live && response.ok) setView(decode(await response.json()));
      } catch {
        // the status line says when the engine is unreachable
      }
    }, wait);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [layer.id, key, paused]);
  return view;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const LEFT = 52; // room for the input labels
const RIGHT = 26; // and the outputs'
const TOP = 20; // and the column names

function columnName(view: WeightsView, c: number) {
  return c === 0 ? "Inputs" : c === view.layers.length ? "Out" : `Layer ${c}`;
}

/** The network as links. Hover a neuron to see all its inputs; click to edit it. */
function Links({ view, pick, onPick }: { view: WeightsView; pick: Pick; onPick: (p: Pick) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 300, h: 200 });
  const [hover, setHover] = useState<Pick | null>(null);
  const cols = useRef<Column[]>([]);

  useLayoutEffect(() => {
    const el = canvas.current!.parentElement!;
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size.w, size.h);
    const laid = layout(columnSizes(view), size.w - LEFT - RIGHT, size.h - TOP - 6, 6).map((col) => ({ ...col, x: col.x + LEFT, ys: col.ys.map((y) => y + TOP) }));
    cols.current = laid;
    const [pos, neg, ink, dim, faint, accent] = ["--c-accent", "--c-series-2", "--c-ink", "--c-ink-dim", "--c-ink-faint", "--c-accent-strong"].map(css);

    const wire = (c: number, j: number, k: number, strength: number, width: number) => {
      const w = weight(view.layers[c - 1], j, k);
      g.strokeStyle = w >= 0 ? pos : neg;
      g.globalAlpha = Math.min(1, strength);
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(laid[c - 1].x, laid[c - 1].ys[k]);
      g.lineTo(laid[c].x, laid[c].ys[j]);
      g.stroke();
    };
    // every neuron's three strongest inputs, faint
    view.layers.forEach((l, i) => {
      let most = 1e-9;
      for (let n = 0; n < l.w.length; n++) most = Math.max(most, Math.abs(l.w[n]));
      for (let j = 0; j < l.rows; j++) for (const k of topInputs(l, j, 3)) wire(i + 1, j, k, (0.12 + 0.4 * Math.abs(weight(l, j, k)) / most) * (l.rows > 200 ? 0.5 : 1), 1);
    });
    // the picked neuron's (and the hovered one's) inputs, all of them
    for (const [p, strong] of [[hover, 0.6], [pick, 1]] as const) {
      if (!p || p.column < 1) continue;
      const l = view.layers[p.column - 1];
      const most = barRange(Array.from({ length: l.cols }, (_, k) => weight(l, p.index, k)));
      for (let k = 0; k < l.cols; k++) {
        const a = Math.abs(weight(l, p.index, k)) / most;
        wire(p.column, p.index, k, strong * (0.25 + a), 0.8 + 2.5 * a);
      }
    }
    g.globalAlpha = 1;
    // neurons
    laid.forEach((col, c) => {
      const r = Math.max(1.2, Math.min(4, col.step / 2.4));
      g.fillStyle = dim;
      for (const y of col.ys) {
        g.beginPath();
        g.arc(col.x, y, r, 0, 2 * Math.PI);
        g.fill();
      }
      g.fillStyle = faint;
      g.font = "10px sans-serif";
      g.textAlign = "center";
      g.fillText(columnName(view, c), col.x, 11);
      // names of the inputs and outputs, where there is room
      if ((c === 0 || c === laid.length - 1) && col.step >= 9) {
        g.fillStyle = dim;
        g.textAlign = c === 0 ? "right" : "left";
        col.ys.forEach((y, i) => g.fillText(neuronLabel(view, c, i).slice(0, 8), col.x + (c === 0 ? -7 : 7), y + 3.5));
      }
    });
    for (const [p, colour, ring] of [[hover, ink, 5], [pick, accent, 6]] as const) {
      if (!p) continue;
      const col = laid[p.column];
      if (!col || p.index >= col.ys.length) continue;
      g.strokeStyle = colour;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(col.x, col.ys[p.index], ring, 0, 2 * Math.PI);
      g.stroke();
    }
  }, [view, size, pick, hover]);

  const at = (e: React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return hit(cols.current, e.clientX - r.left, e.clientY - r.top);
  };
  return (
    <div className="weights-links" {...helpAttrs("Links", "Dots are neurons; lines their three strongest inputs, orange positive, blue negative.", "Hover shows all of a neuron's inputs · click picks it to edit")}>
      <canvas
        ref={canvas}
        style={{ width: size.w, height: size.h }}
        data-hover={hover ? `${hover.column}:${hover.index}` : undefined}
        onMouseMove={(e) => {
          const h = at(e);
          if (h?.column !== hover?.column || h?.index !== hover?.index) setHover(h);
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          const h = at(e);
          if (h && h.column > 0) onPick(h);
        }}
      />
      {hover && (
        <span className="weights-hover">
          {columnName(view, hover.column)} · {neuronLabel(view, hover.column, hover.index)}
          {hover.column === 0 ? "" : " · click to edit"}
        </span>
      )}
    </div>
  );
}

/** One weight as a bar from the middle: drag to set it, right-click puts back its starting value. */
function Bar({ label, value, range, onDrag, onEnd, onReset, help }: { label: string; value: number; range: number; onDrag: (v: number) => void; onEnd: () => void; onReset: () => void; help: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const valueAt = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    return +Math.max(-range, Math.min(range, ((x - r.left) / r.width) * 2 * range - range)).toFixed(3);
  };
  const share = Math.min(1, Math.abs(value) / range) * 50;
  return (
    <div className="weight-row" {...helpAttrs(label, help, "Drag sets it · right-click puts back its starting value")}>
      <span className="weight-label">{label}</span>
      <div
        ref={track}
        className="weight-track"
        data-dragging={dragging || undefined}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          onDrag(valueAt(e.clientX));
        }}
        onPointerMove={(e) => dragging && onDrag(valueAt(e.clientX))}
        onPointerUp={() => {
          if (!dragging) return;
          setDragging(false);
          onEnd();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onReset();
        }}
      >
        <div className="weight-fill" data-sign={value < 0 ? "neg" : "pos"} style={value < 0 ? { right: "50%", width: `${share}%` } : { left: "50%", width: `${share}%` }} />
      </div>
      <span className="weight-value">{value.toFixed(2)}</span>
    </div>
  );
}

/** The picked neuron: its bias and each incoming weight. */
function NeuronEditor({ layer, view, pick, onPick, onDragging }: { layer: CPPNLayer; view: WeightsView; pick: Pick; onPick: (p: Pick) => void; onDragging: (on: boolean) => void }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const l = view.layers[pick.column - 1];
  const row = Array.from({ length: l.cols }, (_, k) => weight(l, pick.index, k));
  const bias = l.b ? l.b[pick.index] : null;
  const [draft, setDraft] = useState<Record<string, number>>({});
  const gesture = useRef<string | null>(null);
  const [range, setRange] = useState(1);
  const key = `${layer.id}:${pick.column}:${pick.index}`;
  useEffect(() => {
    if (gesture.current) return; // the range holds still while a bar is dragged
    setDraft({});
    setRange(barRange(bias === null ? row : [...row, bias]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, key]);
  const target = { id: layer.id, layer: pick.column - 1, neuron: pick.index };
  const drag = (name: string, v: number) => {
    if (!gesture.current) {
      gesture.current = newGestureId();
      onDragging(true);
    }
    setDraft((d) => ({ ...d, [name]: v }));
    sendCmd(name === "bias" ? { op: "set_weights", ...target, bias: v } : { op: "set_weights", ...target, input: Number(name), value: v }, gesture.current);
  };
  const end = () => {
    gesture.current = null;
    onDragging(false);
  };
  const rows = l.rows;
  const step = (d: number) => onPick({ column: pick.column, index: (pick.index + d + rows) % rows });
  const name = pick.column === view.layers.length ? `Out · ${neuronLabel(view, pick.column, pick.index)}` : `Layer ${pick.column} · neuron ${pick.index + 1} of ${rows}`;
  const from = (k: number) => (pick.column === 1 ? neuronLabel(view, 0, k) : `n${k + 1}`);
  return (
    <div className="neuron-editor">
      <div className="neuron-head">
        <Button onClick={() => step(-1)} help="The neuron above this one in its layer.">
          <StepIcon back /> Prev
        </Button>
        <b className="neuron-name">{name}</b>
        <Button onClick={() => step(1)} help="The neuron below this one in its layer.">
          Next <StepIcon />
        </Button>
        <span className="neuron-gap" />
        <Button onClick={() => sendCmd({ op: "reset_weights", ...target, to: "start" })} help="This neuron's weights and bias back to how the seed drew them.">
          <SnapBackIcon /> Restore neuron
        </Button>
        <Button onClick={() => sendCmd({ op: "reset_weights", ...target, to: "zero" })} help="Every input weight and the bias of this neuron to zero: it goes quiet.">
          <ZeroIcon /> Zero neuron
        </Button>
      </div>
      <div className="neuron-rows">
        {bias !== null && (
          <Bar
            label="bias"
            value={draft.bias ?? bias}
            range={range}
            help="Shifts this neuron's sum before its activation."
            onDrag={(v) => drag("bias", v)}
            onEnd={end}
            onReset={() => sendCmd({ op: "reset_weights", ...target, to: "start", bias: true })}
          />
        )}
        {row.map((w, k) => (
          <Bar
            key={k}
            label={from(k)}
            value={draft[k] ?? w}
            range={range}
            help={`How strongly ${from(k)} feeds this neuron. Orange adds, blue takes away.`}
            onDrag={(v) => drag(String(k), v)}
            onEnd={end}
            onReset={() => sendCmd({ op: "reset_weights", ...target, input: k, to: "start" })}
          />
        ))}
      </div>
    </div>
  );
}

export function WeightsDrawer() {
  const open = useApp((s) => s.weightsOpen);
  const setOpen = useApp((s) => s.setWeightsOpen);
  const layer = useApp(selectedLayer);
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
    <section className="weights-drawer" style={{ height }} aria-label="Weights">
      <div className="weights-resize" role="separator" aria-orientation="horizontal" title="Drag to resize. Double-click to put it back." onPointerDown={resize} onDoubleClick={() => (localStorage.removeItem(HEIGHT_KEY), setHeight(280))} />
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

function DrawerBody({ layer, onClose }: { layer: CPPNLayer; onClose: () => void }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const [dragging, setDragging] = useState(false);
  const view = useWeights(layer, dragging);
  const [pick, setPick] = useState<Pick>({ column: 1, index: 0 });
  const sizes = view ? columnSizes(view) : [];
  const shown = view && pick.column < sizes.length && pick.index < sizes[pick.column] ? pick : { column: 1, index: 0 };
  return (
    <HoverScope bodyClass="weights-body">
      <div className="weights-bar">
        <b className="weights-title">
          <WeightsIcon /> Weights · {layer.name}
        </b>
        <span className="neuron-gap" />
        <Button onClick={() => sendCmd({ op: "reset_weights", id: layer.id, to: "start" })} help="Every weight back to how the seed drew it. Undo brings your edits back.">
          <SnapBackIcon /> Restore all
        </Button>
        {view?.original && (
          <Button onClick={() => sendCmd({ op: "reset_weights", id: layer.id, to: "original" })} help="Every weight back to how it was before training began.">
            <OriginalIcon /> Before training
          </Button>
        )}
        <Button onClick={() => sendCmd({ op: "reset_weights", id: layer.id, to: "zero" })} help="Every weight and bias to zero: a flat grey picture to build up by hand.">
          <ZeroIcon /> Zero all
        </Button>
        <Button onClick={onClose} help="Closes the weights drawer. Your edits stay.">
          <CloseIcon /> Close
        </Button>
      </div>
      {view ? (
        <div className="weights-split">
          <Links view={view} pick={shown} onPick={setPick} />
          <NeuronEditor layer={layer} view={view} pick={shown} onPick={setPick} onDragging={setDragging} />
        </div>
      ) : (
        <div className="weights-empty">Reading the weights…</div>
      )}
    </HoverScope>
  );
}
