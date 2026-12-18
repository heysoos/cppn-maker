// The weights drawer under the canvas: the selected network drawn as links (each neuron wired to
// its three strongest inputs) on the left. Click a neuron and the rest fades back while its
// inputs and outputs stand out; on the right, every weight into it and out of it as a grid of
// cells to drag. Weights go back to the seed's draw, a preset's or where training stopped.
// Every edit is a command (set_weights, reset_weights), one undo step per drag.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { CPPNLayer } from "../protocol";
import { Icon } from "../effects/icons";
import { HoverScope } from "../kit/HoverScope";
import { helpAttrs } from "../kit/help";
import { newGestureId, selectedLayer, useApp } from "../state/store";
import { barRange, cellAt, cellGrid, columnSizes, decode, hit, layout, neuronLabel, outgoing, topInputs, weight, type Column, type RestorePoint, type WeightsView } from "../weights/view";
import { Button } from "./controls";
import { CloseIcon, PresetIcon, SeedIcon, StepIcon, WeightsIcon, ZeroIcon } from "./icons";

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
function Links({ view, pick, focus, onPick, onClear }: { view: WeightsView; pick: Pick; focus: boolean; onPick: (p: Pick) => void; onClear: () => void }) {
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
    // every neuron's three strongest inputs, faint; further back while a neuron is picked
    const back = focus ? 0.15 : 1;
    view.layers.forEach((l, i) => {
      let most = 1e-9;
      for (let n = 0; n < l.w.length; n++) most = Math.max(most, Math.abs(l.w[n]));
      for (let j = 0; j < l.rows; j++) for (const k of topInputs(l, j, 3)) wire(i + 1, j, k, back * (0.12 + (0.4 * Math.abs(weight(l, j, k))) / most) * (l.rows > 200 ? 0.5 : 1), 1);
    });
    // the picked neuron's (and the hovered one's) inputs and outputs, all of them
    const near = new Set<string>();
    for (const [p, strong] of [[hover, 0.6], [focus ? pick : null, 1]] as const) {
      if (!p) continue;
      near.add(`${p.column}:${p.index}`);
      if (p.column >= 1) {
        const l = view.layers[p.column - 1];
        const most = barRange(Array.from({ length: l.cols }, (_, k) => weight(l, p.index, k)));
        for (let k = 0; k < l.cols; k++) {
          const a = Math.abs(weight(l, p.index, k)) / most;
          wire(p.column, p.index, k, strong * (0.25 + a), 0.8 + 2.5 * a);
          near.add(`${p.column - 1}:${k}`);
        }
      }
      const out = outgoing(view, p.column, p.index);
      const most = barRange(out);
      out.forEach((w, j) => {
        const a = Math.abs(w) / most;
        wire(p.column + 1, j, p.index, strong * (0.25 + a), 0.8 + 2.5 * a);
        near.add(`${p.column + 1}:${j}`);
      });
    }
    g.globalAlpha = 1;
    // neurons: those wired to the picked one stay bright
    laid.forEach((col, c) => {
      const r = Math.max(1.2, Math.min(4, col.step / 2.4));
      col.ys.forEach((y, i) => {
        g.fillStyle = dim;
        g.globalAlpha = focus && !near.has(`${c}:${i}`) ? 0.35 : 1;
        g.beginPath();
        g.arc(col.x, y, r, 0, 2 * Math.PI);
        g.fill();
      });
      g.globalAlpha = 1;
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
    for (const [p, colour, ring] of [[hover, ink, 5], [focus ? pick : null, accent, 6]] as const) {
      if (!p) continue;
      const col = laid[p.column];
      if (!col || p.index >= col.ys.length) continue;
      g.strokeStyle = colour;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(col.x, col.ys[p.index], ring, 0, 2 * Math.PI);
      g.stroke();
    }
  }, [view, size, pick, hover, focus]);

  const at = (e: React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return hit(cols.current, e.clientX - r.left, e.clientY - r.top);
  };
  return (
    <div className="weights-links" {...helpAttrs("Links", "Dots are neurons; lines their three strongest inputs, orange positive, blue negative.", "Hover shows a neuron's inputs and outputs · click picks it · click empty space to see all")}>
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
          else if (!h) onClear();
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

const POINTS: { to: RestorePoint; icon: ReactNode; label: string; what: string }[] = [
  { to: "seed", icon: <SeedIcon />, label: "Seed", what: "as the seed drew them" },
  { to: "preset", icon: <PresetIcon />, label: "Preset", what: "as the preset loaded them" },
  { to: "trained", icon: <Icon name="train" size={16} />, label: "Trained", what: "as training last left them" },
];

/** Buttons that put weights back: one for each restore point the layer has, then Zero. */
function RestoreButtons({ view, whose, zero, onRestore }: { view: WeightsView; whose: string; zero: string; onRestore: (to: RestorePoint | "zero") => void }) {
  return (
    <span className="weights-restore" role="group" aria-label={`Put back: ${whose}`}>
      {POINTS.filter((p) => view.restore.includes(p.to)).map((p) => (
        <Button key={p.to} onClick={() => onRestore(p.to)} help={`${whose} back ${p.what}. Undo brings your edits back.`}>
          {p.icon} {p.label}
        </Button>
      ))}
      <Button onClick={() => onRestore("zero")} help={zero}>
        <ZeroIcon /> Zero
      </Button>
    </span>
  );
}

const latest = (view: WeightsView) => view.restore[view.restore.length - 1] ?? "seed";

/** Weights as a grid of square cells: orange adds, blue takes away, brighter is stronger. Drag a
 *  cell up or down to change it; right-click puts it back. */
function Cells({ values, range, name, help, keys, grow, onHover, onDrag, onEnd, onReset }: {
  values: number[];
  range: number;
  name: string;
  help: string;
  keys: string;
  grow: number;
  onHover: (k: number | null) => void;
  onDrag: (k: number, v: number) => void;
  onEnd: () => void;
  onReset: (k: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 200, h: 40 });
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ k: number; y: number; v: number } | null>(null);
  const grid = cellGrid(values.length, size.w, size.h);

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
    const [pos, neg, well, ink, accent] = ["--c-accent", "--c-series-2", "--c-well", "--c-ink", "--c-accent-strong"].map(css);
    const inset = grid.size >= 6 ? 1 : 0;
    values.forEach((w, k) => {
      const x = (k % grid.cols) * grid.size;
      const y = Math.floor(k / grid.cols) * grid.size;
      g.globalAlpha = 1;
      g.fillStyle = well;
      g.fillRect(x + inset, y + inset, grid.size - 2 * inset, grid.size - 2 * inset);
      g.globalAlpha = Math.min(1, 0.06 + Math.abs(w) / range);
      g.fillStyle = w >= 0 ? pos : neg;
      g.fillRect(x + inset, y + inset, grid.size - 2 * inset, grid.size - 2 * inset);
    });
    g.globalAlpha = 1;
    const ring = drag.current?.k ?? hover;
    if (ring !== null && ring < values.length) {
      g.strokeStyle = drag.current ? accent : ink;
      g.lineWidth = 1.5;
      g.strokeRect((ring % grid.cols) * grid.size + 0.75, Math.floor(ring / grid.cols) * grid.size + 0.75, grid.size - 1.5, grid.size - 1.5);
    }
  }, [values, range, size, hover, grid.cols, grid.size]);

  const at = (e: React.PointerEvent | React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return cellAt(grid, e.clientX - r.left, e.clientY - r.top, values.length);
  };
  const point = (k: number | null) => {
    setHover(k);
    onHover(k);
  };
  return (
    <div className="neuron-cells" style={{ flexGrow: grow }} {...helpAttrs(name, help, keys)}>
      <canvas
        ref={canvas}
        style={{ width: size.w, height: size.h }}
        onPointerDown={(e) => {
          const k = at(e);
          if (e.button !== 0 || k === null) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { k, y: e.clientY, v: values[k] };
          point(k);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) {
            onDrag(d.k, +(d.v + ((d.y - e.clientY) / 80) * range).toFixed(3)); // 80 px up adds the range
            return;
          }
          const k = at(e);
          if (k !== hover) point(k);
        }}
        onPointerUp={() => {
          if (!drag.current) return;
          drag.current = null;
          onEnd();
        }}
        onPointerLeave={() => !drag.current && point(null)}
        onContextMenu={(e) => {
          e.preventDefault();
          const k = at(e);
          if (k !== null) onReset(k);
        }}
      />
    </div>
  );
}

/** One weight as a bar from the middle: drag to set it, right-click puts it back. */
function Bar({ label, value, range, onDrag, onEnd, onReset, help, keys }: { label: string; value: number; range: number; onDrag: (v: number) => void; onEnd: () => void; onReset: () => void; help: string; keys: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const valueAt = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    return +Math.max(-range, Math.min(range, ((x - r.left) / r.width) * 2 * range - range)).toFixed(3);
  };
  const share = Math.min(1, Math.abs(value) / range) * 50;
  return (
    <div className="weight-row" {...helpAttrs(label, help, keys)}>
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

/** The picked neuron: its bias, every weight into it and every weight out of it. */
function NeuronEditor({ layer, view, pick, onPick, onDragging }: { layer: CPPNLayer; view: WeightsView; pick: Pick; onPick: (p: Pick) => void; onDragging: (on: boolean) => void }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const l = view.layers[pick.column - 1];
  const next = view.layers[pick.column];
  const row = Array.from({ length: l.cols }, (_, k) => weight(l, pick.index, k));
  const out = outgoing(view, pick.column, pick.index);
  const bias = l.b ? l.b[pick.index] : null;
  const [draft, setDraft] = useState<Record<string, number>>({});
  const gesture = useRef<string | null>(null);
  const [range, setRange] = useState(1);
  const [pointed, setPointed] = useState<{ out: boolean; k: number } | null>(null);
  const key = `${layer.id}:${pick.column}:${pick.index}`;
  useEffect(() => setPointed(null), [key]);
  useEffect(() => {
    if (gesture.current) return; // the scale holds still while a weight is dragged
    setDraft({});
    setRange(barRange([...row, ...out, ...(bias === null ? [] : [bias])]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, key]);
  const me = { id: layer.id, layer: pick.column - 1, neuron: pick.index };
  const back = latest(view);
  const drag = (name: string, cmd: Record<string, unknown>, v: number) => {
    if (!gesture.current) {
      gesture.current = newGestureId();
      onDragging(true);
    }
    setDraft((d) => ({ ...d, [name]: v }));
    sendCmd({ op: "set_weights", id: layer.id, ...cmd } as never, gesture.current);
  };
  const end = () => {
    gesture.current = null;
    onDragging(false);
  };
  const rows = l.rows;
  const step = (d: number) => onPick({ column: pick.column, index: (pick.index + d + rows) % rows });
  const last = pick.column === view.layers.length;
  const name = last ? `Out · ${neuronLabel(view, pick.column, pick.index)}` : `Layer ${pick.column} · n${pick.index + 1} of ${rows}`;
  const short = last ? neuronLabel(view, pick.column, pick.index) : `n${pick.index + 1}`;
  const from = (k: number) => neuronLabel(view, pick.column - 1, k);
  const to = (j: number) => neuronLabel(view, pick.column + 1, j);
  const source = pick.column === 1 ? "the inputs" : `Layer ${pick.column - 1}`;
  const sink = pick.column + 1 === view.layers.length ? "the output" : `Layer ${pick.column + 1}`;
  const ins = row.map((w, k) => draft[`i${k}`] ?? w);
  const outs = out.map((w, j) => draft[`o${j}`] ?? w);
  const readout = !pointed ? null : pointed.out ? `${short} → ${to(pointed.k)} · ${outs[pointed.k]?.toFixed(2)}` : `${from(pointed.k)} → ${short} · ${ins[pointed.k]?.toFixed(2)}`;
  const keys = `Drag a cell up or down · right-click puts it back to ${back}`;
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
      </div>
      <div className="neuron-head">
        <span className="weights-restore-label">This neuron to</span>
        <RestoreButtons view={view} whose="This neuron's weights in and its bias" zero="This neuron's weights in and its bias to zero: it goes quiet." onRestore={(to) => sendCmd({ op: "reset_weights", ...me, to })} />
      </div>
      <div className="neuron-grids">
        {bias !== null && (
          <Bar
            label="bias"
            value={draft.bias ?? bias}
            range={range}
            help="Shifts this neuron's sum before its activation."
            keys={`Drag sets it · right-click puts it back to ${back}`}
            onDrag={(v) => drag("bias", { layer: me.layer, neuron: me.neuron, bias: v }, v)}
            onEnd={end}
            onReset={() => sendCmd({ op: "reset_weights", ...me, to: back, bias: true })}
          />
        )}
        <span className="neuron-grid-title">In · {row.length} from {source}</span>
        <Cells
          values={ins}
          range={range}
          name="Weights in"
          help={`How strongly each of ${source} feeds ${short}. Orange adds, blue takes away; brighter is stronger.`}
          keys={keys}
          grow={Math.max(1, row.length)}
          onHover={(k) => setPointed(k === null ? null : { out: false, k })}
          onDrag={(k, v) => drag(`i${k}`, { layer: me.layer, neuron: me.neuron, input: k, value: v }, v)}
          onEnd={end}
          onReset={(k) => sendCmd({ op: "reset_weights", ...me, input: k, to: back })}
        />
        {next && (
          <>
            <span className="neuron-grid-title">Out · {out.length} to {sink}</span>
            <Cells
              values={outs}
              range={range}
              name="Weights out"
              help={`How strongly ${short} feeds each of ${sink}. Orange adds, blue takes away; brighter is stronger.`}
              keys={keys}
              grow={Math.max(1, out.length)}
              onHover={(j) => setPointed(j === null ? null : { out: true, k: j })}
              onDrag={(j, v) => drag(`o${j}`, { layer: pick.column, neuron: j, input: pick.index, value: v }, v)}
              onEnd={end}
              onReset={(j) => sendCmd({ op: "reset_weights", id: layer.id, layer: pick.column, neuron: j, input: pick.index, to: back })}
            />
          </>
        )}
      </div>
      <div className="neuron-readout">{readout ?? "Point at a cell to read it."}</div>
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
  const [pick, setPickState] = useState<Pick>({ column: 1, index: 0 });
  const [focus, setFocus] = useState(false); // a neuron was picked: it stands out, the rest fades back
  const setPick = (p: Pick) => {
    setPickState(p);
    setFocus(true);
  };
  const sizes = view ? columnSizes(view) : [];
  const shown = view && pick.column < sizes.length && pick.index < sizes[pick.column] ? pick : { column: 1, index: 0 };
  return (
    <HoverScope bodyClass="weights-body">
      <div className="weights-bar">
        <b className="weights-title">
          <WeightsIcon /> Weights · {layer.name}
        </b>
        <span className="neuron-gap" />
        {view && (
          <>
            <span className="weights-restore-label">All to</span>
            <RestoreButtons view={view} whose="Every weight and bias" zero="Every weight and bias to zero: a flat grey picture to build up by hand." onRestore={(to) => sendCmd({ op: "reset_weights", id: layer.id, to })} />
          </>
        )}
        <Button onClick={onClose} help="Closes the weights drawer. Your edits stay.">
          <CloseIcon /> Close
        </Button>
      </div>
      {view ? (
        <div className="weights-split">
          <Links view={view} pick={shown} focus={focus} onPick={setPick} onClear={() => setFocus(false)} />
          {focus ? (
            <NeuronEditor layer={layer} view={view} pick={shown} onPick={setPick} onDragging={setDragging} />
          ) : (
            <div className="neuron-editor neuron-none">Click a neuron to see the weights into it and out of it, and to change them.</div>
          )}
        </div>
      ) : (
        <div className="weights-empty">Reading the weights…</div>
      )}
    </HoverScope>
  );
}
