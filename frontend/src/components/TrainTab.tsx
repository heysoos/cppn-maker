// Training a CPPN layer: what to aim for, how fast to learn, and a live view of the losses.
// Settings are ordinary document edits; the engine re-reads them every few milliseconds, so
// everything here can be changed while a run is going.
import type { ReactNode } from "react";
import { Fragment, useEffect, useRef, useState } from "react";
import { chooseImage, send } from "../net/socket";
import { DEFAULT_TRAIN, type CPPNLayer, type HistoryRow, type Objective, type TrainEvent, type TrainSpec } from "../protocol";
import { EVENT_KINDS, eventMarks, markHelp, type EventMark } from "../kit/events";
import { panView, shownSteps, zoomView, type ChartView } from "../kit/chartView";
import { channelChoices, toggleChannel, trainedChannels } from "../channels";
import { useApp } from "../state/store";
import { Button, IconButton, NumberField, Section, Segmented, Select, Slider, Toggle } from "./controls";
import { TrashIcon } from "./icons";
import { useWidth } from "../kit/useWidth";
import { lrPlan } from "../kit/lr";
import { coarseSize, trainingGrid } from "../kit/coarse";
import { maxPoints, othersKey, shownPoints, storedPoints } from "../training";
import type { Patches } from "../patches";
import { PatchStrip, usePatches } from "./PatchStrip";
import { gridDots, samplingHint, type Samples } from "../kit/samples";
import { mapChannels, wireWidth, type MapChannel } from "../kit/objMap";
import { Thumb } from "./LayersPanel";
import { AnchorIcon, Bars, Block, Card, CategoryLegend, CheckedPicture, Choice, FadeProfile, helpAttrs, Setting } from "../kit";
import { TRAIN } from "../settings/train";
import { ADD_ITEMS, CATEGORIES, describeObjective, OBJECTIVE, weightBar, type AddItem, type Category } from "../settings/objectives";

const KIND_LABEL: Record<Objective["kind"], string> = { image: "Match an image", style: "Match a style", spectral: "Match a spectrum", text: "Match a description", anchor: "Stay near the original weights" };

function title(o: Objective): string {
  if (o.kind === "image" && o.source === "vignette") return o.channels === "a" ? "Fade out toward the edges" : "Match a vignette";
  if (o.kind === "image" && o.source === "layer") return o.channels === "a" ? "Take transparency from a layer" : "Match a layer";
  if (o.kind === "image" && o.source === "original") return "Match the original picture";
  if (o.source === "layers") return o.kind === "image" ? "Match the target layers" : o.kind === "style" ? "Match the target layers' style" : "Match the target layers' spectrum";
  if (o.source === "original") return o.kind === "style" ? "Keep the original look" : "Keep the original spectrum";
  return KIND_LABEL[o.kind];
}

/** What the original's picture changes with: the kept weights, and the layer's colour settings. */
function useOriginalVersion(layerId: string): string | null {
  return useApp((s) => (s.anchors[layerId] ? `${s.anchors[layerId]}-${hashKey(JSON.stringify(s.doc?.layers.find((l) => l.id === layerId)?.adjust))}` : null));
}

/** The layer's "original": the picture it made when training first began (until replaced), shown so it is clear what is being kept. */
function Original({ layerId, children }: { layerId: string; children: ReactNode }) {
  const version = useOriginalVersion(layerId);
  return (
    <div className="original">
      {version ? (
        <img className="original-thumb" src={`/api/layers/${layerId}/original?size=220&v=${version}`} alt="The original picture of this layer" title="The original: what this layer looked like before training" />
      ) : (
        <div className="original-thumb original-empty">The original is taken when training starts</div>
      )}
      <div className="original-text">
        <p className="hint">{children}</p>
        <Button onClick={() => send({ type: "train", action: "anchor", layer: layerId })} title="Replace the original with the picture as it is right now. Pausing, resuming, undoing and reopening the project all keep the original; only this button, a new seed or a preset change it.">
          Use the current picture instead
        </Button>
      </div>
    </div>
  );
}
const SERIES = 6;

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function fmt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "–";
  return Math.abs(value) >= 100 || Math.abs(value) < 0.001 ? value.toExponential(2) : value.toPrecision(3);
}

/** A step size of 1, 2 or 5 times a power of ten that gives about `count` steps across `span`. */
function niceStep(span: number, count: number): number {
  const raw = Math.max(span, 1) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / pow;
  return (unit < 1.5 ? 1 : unit < 3.5 ? 2 : unit < 7.5 ? 5 : 10) * pow;
}

function short(step: number): string {
  return step >= 10000 ? `${+(step / 1000).toFixed(1)}k` : String(step);
}

/**
 * Loss against step on a log scale: the total, and each objective's own (unweighted) loss.
 * Vertical marks show where the learning rate changed, by decay or by hand. Hover to read a step.
 * Under it, a strip marks where settings were changed during the run, coloured by kind.
 * The wheel zooms into the steps around the pointer, dragging moves along the run, and a middle- or
 * right-click shows the whole run again. Zoomed at the end, the chart follows a run going on.
 */
function LossChart({ history, objectives, events }: { history: HistoryRow[]; objectives: Objective[]; events: TrainEvent[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useApp((s) => s.theme);
  const [hover, setHover] = useState<number | null>(null); // x in CSS pixels
  const [readout, setReadout] = useState<HistoryRow | null>(null);
  const [pointed, setPointed] = useState<EventMark | null>(null); // the strip's mark under the pointer
  const pad = { l: 40, r: 8, t: 14, b: 20 };
  const [stripRef, stripWidth] = useWidth<HTMLDivElement>();
  const drawn = history.length >= 2;
  const first = drawn ? history[0][0] : 0;
  const last = drawn ? history[history.length - 1][0] : 1;
  const [view, setView] = useState<ChartView>(null);
  useEffect(() => setView(null), [first]); // another layer's chart, or a run started over
  const { x0, x1, follow } = shownSteps(view, first, last);
  const shown = view ? events.filter((e) => e.step >= x0 && (follow || e.step <= x1)) : events;
  const marks = drawn ? eventMarks(shown, x0, x1, pad.l, stripWidth - pad.r) : [];
  // the wheel zooms around the step under the pointer; it must not scroll the panel meanwhile
  const boxRef = useRef<HTMLDivElement>(null);
  const span = useRef({ first, last, x0, x1 });
  span.current = { first, last, x0, x1 };
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const wheel = (e: WheelEvent) => {
      const canvas = ref.current;
      const { first, last, x0, x1 } = span.current;
      if (!canvas || last - first < 2) return;
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const t = Math.min(Math.max((e.clientX - r.left - pad.l) / Math.max(r.width - pad.l - pad.r, 1), 0), 1);
      const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      setView((v) => zoomView(v, first, last, x0 + t * (x1 - x0), Math.exp(delta * 0.002)));
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = useRef<{ x: number; view: ChartView } | null>(null);
  const kinds = (Object.keys(EVENT_KINDS) as (keyof typeof EVENT_KINDS)[]).filter((k) => events.some((e) => e.kind === k));

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const g = canvas.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const faint = cssVar("--c-ink-faint");
    const line = cssVar("--c-line-soft");
    const accent = cssVar("--c-accent");
    g.font = `${cssVar("--fs-small")} ${cssVar("--font-ui")}`;
    g.fillStyle = faint;
    g.lineWidth = 1;
    if (history.length < 2) {
      g.textAlign = "center";
      g.fillText("The losses will be drawn here as training runs.", w / 2, h / 2);
      setReadout(null);
      return;
    }
    const series: { colour: string; value: (row: HistoryRow) => number | undefined; width: number }[] = [
      { colour: cssVar("--c-ink"), value: (row) => row[1], width: 1.6 },
      ...objectives.map((o, i) => ({ colour: cssVar(`--c-series-${(i % SERIES) + 1}`), value: (row: HistoryRow) => row[2][o.id], width: 1.1 })),
    ];
    // the rows in view, and one either side so the lines run to the edges
    const from = Math.max(0, history.findIndex((row) => row[0] >= x0) - 1);
    let to = history.length;
    for (let i = from; i < history.length; i++) if (history[i][0] > x1) { to = i + 1; break; }
    const rows = history.slice(from, to);
    const inView = rows.filter((row) => row[0] >= x0 && row[0] <= x1);
    let lo = Infinity;
    let hi = -Infinity;
    for (const row of inView.length ? inView : rows) {
      for (const s of series) {
        const v = s.value(row);
        if (v !== undefined && v > 0 && Number.isFinite(v)) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      }
    }
    if (!Number.isFinite(lo)) return;
    const l0 = Math.floor(Math.log10(lo));
    let l1 = Math.ceil(Math.log10(hi));
    if (l1 === l0) l1 += 1;
    const left = pad.l;
    const right = w - pad.r;
    const top = pad.t;
    const bottom = h - pad.b;
    const X = (step: number) => left + ((step - x0) / (x1 - x0)) * (right - left);
    const Y = (v: number) => top + (1 - (Math.log10(v) - l0) / (l1 - l0)) * (bottom - top);
    const crisp = (v: number) => Math.round(v) + 0.5;

    // loss axis: a line and label per decade, short marks at 2..9 in between
    g.textAlign = "right";
    g.textBaseline = "middle";
    const fewDecades = l1 - l0 <= 2;
    for (let e = l0; e <= l1; e++) {
      const y = crisp(Y(10 ** e));
      g.strokeStyle = line;
      g.beginPath();
      g.moveTo(left, y);
      g.lineTo(right, y);
      g.stroke();
      g.fillText(`1e${e}`, left - 6, y);
      if (e === l1) break;
      g.strokeStyle = faint;
      for (let m = 2; m <= 9; m++) {
        const ym = crisp(Y(m * 10 ** e));
        g.beginPath();
        g.moveTo(left - (m === 5 ? 4 : 2), ym);
        g.lineTo(left, ym);
        g.stroke();
        if (fewDecades && (m === 2 || m === 5)) g.fillText(`${m}e${e}`, left - 6, ym);
      }
    }

    // step axis: labelled marks at round steps, four short marks between each pair
    const major = niceStep(x1 - x0, Math.max(2, Math.floor((right - left) / 56)));
    const minor = major / 5;
    g.textBaseline = "top";
    g.textAlign = "center";
    for (let step = Math.ceil(x0 / minor) * minor; step <= x1 + 1e-6; step += minor) {
      const isMajor = Math.abs(step / major - Math.round(step / major)) < 1e-6;
      const x = crisp(X(step));
      g.strokeStyle = faint;
      g.beginPath();
      g.moveTo(x, bottom);
      g.lineTo(x, bottom + (isMajor ? 5 : 2));
      g.stroke();
      if (isMajor && x > left + 8 && x < right - 8) g.fillText(short(Math.round(step)), x, bottom + 6);
    }
    g.strokeStyle = faint;
    g.beginPath();
    g.moveTo(crisp(left), top);
    g.lineTo(crisp(left), crisp(bottom));
    g.lineTo(right, crisp(bottom));
    g.stroke();

    // where the learning rate changed
    g.textBaseline = "alphabetic";
    let lastLabel = -Infinity;
    for (let i = Math.max(from, 1); i < to; i++) {
      const before = history[i - 1][3];
      const now = history[i][3];
      if (before === undefined || now === undefined || Math.abs(now - before) <= 1e-12 * Math.abs(before)) continue;
      if (history[i][0] < x0 || history[i][0] > x1) continue;
      const x = crisp(X(history[i][0]));
      g.strokeStyle = accent;
      g.globalAlpha = 0.55;
      g.setLineDash([2, 3]);
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, bottom);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
      if (x - lastLabel > 44) {
        g.fillStyle = accent;
        g.textAlign = x > right - 40 ? "right" : "left";
        g.fillText(`lr ${fmt(now)}`, x + (x > right - 40 ? -3 : 3), top - 3);
        g.fillStyle = faint;
        lastLabel = x;
      }
    }

    g.save();
    g.beginPath();
    g.rect(left, top - 2, right - left, bottom - top + 4);
    g.clip();
    for (const s of [...series].reverse()) {
      g.strokeStyle = s.colour;
      g.lineWidth = s.width;
      g.beginPath();
      let pen = false;
      for (const row of rows) {
        const v = s.value(row);
        if (v === undefined || !(v > 0)) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(X(row[0]), Y(v));
        else g.moveTo(X(row[0]), Y(v));
        pen = true;
      }
      g.stroke();
    }
    g.restore();

    // the steps of the event mark under the pointer
    if (pointed) {
      g.strokeStyle = cssVar(`--c-event-${pointed.kinds[0]}`);
      g.lineWidth = 1.5;
      for (const step of new Set(pointed.events.map((e) => e.step))) {
        if (step < x0 && view) continue;
        const x = crisp(X(Math.min(Math.max(step, x0), x1)));
        g.beginPath();
        g.moveTo(x, top);
        g.lineTo(x, bottom);
        g.stroke();
      }
      g.lineWidth = 1;
    }

    // the step under the pointer
    if (hover !== null && hover >= left && hover <= right) {
      const want = x0 + ((hover - left) / (right - left)) * (x1 - x0);
      const pool = inView.length ? inView : rows;
      let best = pool[0];
      for (const row of pool) if (Math.abs(row[0] - want) < Math.abs(best[0] - want)) best = row;
      const x = crisp(X(best[0]));
      g.strokeStyle = cssVar("--c-ink-dim");
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, bottom);
      g.stroke();
      for (const s of series) {
        const v = s.value(best);
        if (v === undefined || !(v > 0)) continue;
        g.fillStyle = s.colour;
        g.beginPath();
        g.arc(X(best[0]), Y(v), 2.5, 0, Math.PI * 2);
        g.fill();
      }
      setReadout(best);
    } else setReadout(null);
  }, [history, objectives, theme, hover, pointed, x0, x1]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomed = view !== null && drawn;
  return (
    <div ref={boxRef} className="loss-box">
      <canvas
        ref={ref}
        className="loss-chart"
        data-zoomed={zoomed || undefined}
        data-dragging={drag.current ? true : undefined}
        onPointerDown={(e) => {
          if (e.button === 1) {
            e.preventDefault(); // no autoscroll: the middle button shows the whole run
            setView(null);
          } else if (e.button === 0 && zoomed) {
            drag.current = { x: e.clientX, view };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) {
            const width = Math.max(e.currentTarget.clientWidth - pad.l - pad.r, 1);
            setView(panView(d.view, first, last, (-(e.clientX - d.x) / width) * (x1 - x0)));
          }
          setHover(e.clientX - e.currentTarget.getBoundingClientRect().left);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(e) => {
          e.preventDefault();
          setView(null);
        }}
        {...helpAttrs("Losses", "Wheel to zoom into the steps under the pointer, drag to move along the run. Middle- or right-click shows the whole run.")}
      />
      <div ref={stripRef} className="kit-events" {...helpAttrs("Changes", "Where settings were changed during the run. Point at a mark to read what changed.")}>
        {marks.map((m) => {
          const help = markHelp(m);
          return (
            <span
              key={`${m.events[0].step}-${m.events[0].key}`}
              className="kit-event"
              style={{ left: m.x }}
              onPointerEnter={() => setPointed(m)}
              onPointerLeave={() => setPointed(null)}
              {...helpAttrs(help.title, help.text)}
            >
              {m.kinds.map((k) => (
                <b key={k} style={{ background: EVENT_KINDS[k].colour }} />
              ))}
            </span>
          );
        })}
      </div>
      <div className="legend">
        {pointed ? (
          <span className="kit-event-read">
            <b>{markHelp(pointed).title}</b> {markHelp(pointed).text}
          </span>
        ) : readout ? (
          <>
            <span>
              Step <b>{readout[0]}</b>
            </span>
            <span>Total {fmt(readout[1])}</span>
            {readout[3] !== undefined && <span>lr {fmt(readout[3])}</span>}
          </>
        ) : (
          <span className="legend-hint">
            {zoomed
              ? `Steps ${short(Math.round(x0))}–${short(Math.round(x1))} of ${short(last)}${follow ? ", following the run" : ""}. Middle- or right-click to see it all.`
              : "Point at the chart to read a step, wheel to zoom. Dashed lines mark learning-rate changes."}
          </span>
        )}
      </div>
      {kinds.length > 0 && (
        <div className="kit-legend kit-events-legend">
          {kinds.map((k) => (
            <span key={k}>
              <b style={{ background: EVENT_KINDS[k].colour }} />
              {EVENT_KINDS[k].name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const assetSizes = new Map<string, { width: number; height: number }>();

/** The target image's own size in pixels (asked from the engine once per image). */
function useAssetSize(asset: string | null): { width: number; height: number } | null {
  const [size, setSize] = useState(asset ? (assetSizes.get(asset) ?? null) : null);
  useEffect(() => {
    let live = true;
    setSize(asset ? (assetSizes.get(asset) ?? null) : null);
    if (asset && !assetSizes.has(asset)) {
      fetch(`/api/assets/${asset}/info`)
        .then((r) => (r.ok ? r.json() : null))
        .then((info) => {
          if (!info) return;
          assetSizes.set(asset, info);
          if (live) setSize(info);
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [asset]);
  return size;
}

const FIT_CSS = { cover: "cover", contain: "contain", stretch: "fill" } as const;
const FIT_TEXT = {
  cover: "fills the canvas; what overflows is cut off",
  contain: "fits inside the canvas; the bars are not trained",
  stretch: "is stretched to the canvas shape",
} as const;

/** The canvas, to shape, with the image placed on it the way training will see it. */
function Placement({ objective: o, onReplace }: { objective: Objective; onReplace: () => void }) {
  const canvas = useApp((s) => s.doc!.canvas);
  const resolution = useApp((s) => {
    const layer = s.doc!.layers.find((l) => l.id === s.selectedId);
    return layer?.kind === "cppn" ? (layer.train?.resolution ?? DEFAULT_TRAIN.resolution) : DEFAULT_TRAIN.resolution;
  });
  const size = useAssetSize(o.asset);
  const aspect = canvas.width_px / canvas.height_px;
  const { w: gridW, h: gridH } = trainingGrid(resolution, aspect);
  const boxH = 76;
  const boxW = Math.min(132, Math.max(40, Math.round(boxH * aspect)));
  return (
    <div className="placement">
      <button type="button" className="placement-canvas" style={{ width: boxW, height: Math.round(boxW / aspect) }} onClick={onReplace} title="Choose a different image">
        <img src={`/api/assets/${o.asset}/thumb?size=256`} alt="Target on the canvas" style={{ objectFit: FIT_CSS[o.fit] }} />
      </button>
      <dl className="placement-facts">
        <dt>Image</dt>
        <dd>{size ? `${size.width} × ${size.height}` : "…"}</dd>
        <dt>Canvas</dt>
        <dd>
          {canvas.width_px} × {canvas.height_px}
        </dd>
        <dt>Trains at</dt>
        <dd>
          {gridW} × {gridH}
        </dd>
      </dl>
      <p className="hint">The frame is your canvas. The image {FIT_TEXT[o.fit]}.</p>
    </div>
  );
}

/** Which of the layer's outputs this objective trains, each chip in its output's colour. Two
 * objectives with different outputs can aim at different things. Right-click: all of them. */
function ChannelChips({ channels, hasAlpha, onChange }: { channels: string; hasAlpha: boolean; onChange: (channels: string) => void }) {
  const help = "The outputs of this layer that this goal trains. Give two goals different outputs to aim them at different things: colour at one picture, transparency at another. Right-click: all of them.";
  return (
    <Block label="Trains" help={help}>
      <Choice
        options={channelChoices(hasAlpha)}
        value={[...trainedChannels(channels, hasAlpha)]}
        label="Trains"
        help={help}
        onPick={(c) => (c !== "a" || hasAlpha) && onChange(toggleChannel(channels, c, hasAlpha))}
        onReset={() => channels && onChange("")}
      />
    </Block>
  );
}

/** The vignette as it lies on the canvas: light where the layer stays, dark where it fades away. */
function VignettePreview({ size, softness }: { size: number; softness: number }) {
  const canvas = useApp((s) => s.doc!.canvas);
  const aspect = canvas.width_px / canvas.height_px;
  const width = Math.min(132, Math.max(40, Math.round(76 * aspect)));
  const inner = Math.round(size * (1 - softness) * 100);
  return (
    <div
      className="vignette-preview"
      style={{ width, height: Math.round(width / aspect), backgroundImage: `radial-gradient(ellipse closest-side, var(--c-ink) ${inner}%, var(--c-well) ${Math.max(inner + 1, Math.round(size * 100))}%)` }}
      title="The frame is your canvas"
    />
  );
}

/** What an objective trains this layer toward, as the engine computes it: the target, and in its
 * transparency the fade. Beside it, the fade's profile across the outline. */
function AimPreview({ layerId, objective: o }: { layerId: string; objective: Objective }) {
  const canvas = useApp((s) => s.doc!.canvas);
  const aspect = canvas.width_px / canvas.height_px;
  const src = useAimSrc(layerId, o, 240);
  const help = o.outside === "fade" ? "What this layer is trained toward: the target, fading out around its outline. The checks show where it is asked to be see-through; grey is where it keeps its own colours." : "What this layer is trained toward: the target, and see-through wherever the checks show.";
  return (
    <div className="kit-fade-row">
      <CheckedPicture src={src} aspect={aspect} width={aspect >= 1 ? 120 : Math.round(120 * aspect)} help={help} />
      {o.outside === "fade" && <FadeProfile feather={o.feather} edge={o.edge} />}
    </div>
  );
}

/** The aim picture's address. `outside` asks for it as that Outside choice would make it; the
 * version part changes with anything that changes the picture: the objective, the canvas, the
 * other layers and the kept original. */
function useAimSrc(layerId: string, o: Objective, size: number, outside: Objective["outside"] = o.outside): string {
  const key = useApp((s) =>
    JSON.stringify([o.source, o.asset, o.fit, o.layer, outside, outside === "fade" ? [o.feather, o.edge] : 0, o.channels, s.doc!.canvas.width_px, s.doc!.canvas.height_px, s.anchors[layerId], othersKey(s.doc!, s.renderKeys, s.maskKeys, layerId)]),
  );
  return `/api/layers/${layerId}/aim/${o.id}?size=${size}&outside=${outside}&v=${hashKey(key)}`;
}

/** The target as this objective sees it, large: what the layer is trained toward. */
function TargetPicture({ layerId, objective: o }: { layerId: string; objective: Objective }) {
  const canvas = useApp((s) => s.doc!.canvas);
  const aspect = canvas.width_px / canvas.height_px;
  const src = useAimSrc(layerId, o, 320, "clear");
  const width = aspect >= 1 ? 200 : Math.round(140 * aspect);
  return <CheckedPicture src={src} aspect={aspect} width={width} help="The target as this goal sees it now, see-through where it is empty." />;
}

/** The Outside choices, each drawn on the real target: the layer's own colours, see-through, fading. */
function outsideOptions(srcs: Record<Objective["outside"], string>) {
  const ground = { free: "var(--c-well)", clear: "var(--checker)", fade: "var(--checker)" } as const;
  return OBJECTIVE.outside.options.map((op) => ({ ...op, picture: `url("${srcs[op.value]}") center / contain no-repeat, ${ground[op.value]}` }));
}

/** The Compare choices, each drawn from the real target: its colours, its brightness, its structure. */
function compareOptions(src: string) {
  const filter = { mse: undefined, luma: "grayscale(1)", ssim: "url(#kit-structure)" } as const;
  return OBJECTIVE.metric.options.map((op) => ({
    ...op,
    icon: <img className="kit-icon-img" src={src} alt="" style={{ filter: filter[op.value] }} onError={(e) => (e.currentTarget.style.visibility = "hidden")} />,
  }));
}

/** Light and dark turned into where they change: a picture of what Structure (SSIM) compares. */
function StructureFilter() {
  return (
    <svg width="0" height="0" className="kit-defs" aria-hidden>
      <filter id="kit-structure" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0" />
        <feConvolveMatrix order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" preserveAlpha="true" />
        <feComponentTransfer>
          <feFuncR type="linear" slope="1.5" intercept="0.5" />
          <feFuncG type="linear" slope="1.5" intercept="0.5" />
          <feFuncB type="linear" slope="1.5" intercept="0.5" />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}

/** The target shrunk as Detail shrinks both pictures before comparing them, then drawn back up:
 * what is finer than this is left to the layer. */
function DetailPicture({ src, detail }: { src: string; detail: number }) {
  const canvas = useApp((s) => s.doc!.canvas);
  const resolution = useApp((s) => {
    const layer = s.doc!.layers.find((l) => l.id === s.selectedId);
    return layer?.kind === "cppn" ? (layer.train?.resolution ?? DEFAULT_TRAIN.resolution) : DEFAULT_TRAIN.resolution;
  });
  const aspect = canvas.width_px / canvas.height_px;
  const W = aspect >= 1 ? 56 : Math.max(12, Math.round(42 * aspect));
  const H = Math.max(12, Math.round(W / aspect));
  const ref = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const next = new Image();
      next.onload = () => setImg(next);
      next.src = src;
    }, 150);
    return () => clearTimeout(t);
  }, [src]);
  useEffect(() => {
    const view = ref.current;
    if (!view || !img) return;
    const dpr = window.devicePixelRatio || 1;
    view.width = Math.round(W * dpr);
    view.height = Math.round(H * dpr);
    const small = coarseSize(resolution, aspect, detail);
    const sw = Math.min(small.w, view.width), sh = Math.min(small.h, view.height);
    const tmp = document.createElement("canvas");
    tmp.width = sw;
    tmp.height = sh;
    const t = tmp.getContext("2d")!;
    t.imageSmoothingQuality = "high";
    t.drawImage(img, 0, 0, sw, sh);
    const g = view.getContext("2d")!;
    g.clearRect(0, 0, view.width, view.height);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(tmp, 0, 0, view.width, view.height);
  }, [img, detail, resolution, aspect, W, H]);
  return <canvas ref={ref} className="kit-detail-pic" style={{ width: W, height: H }} {...helpAttrs("Detail", "The target as finely as it is compared at this Detail. Anything finer is left to the layer.")} />;
}

function hashKey(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** The small picture on an objective's card: what it trains toward, where there is one to show. */
function useThumb(o: Objective, layerId: string): string | undefined {
  const version = useOriginalVersion(layerId);
  const aim = useAimSrc(layerId, o, 64, "clear");
  if (o.kind === "image" && (o.source === "layers" || o.source === "layer")) return `center / cover no-repeat url(${aim}), var(--checker)`;
  if (o.asset && (o.source === "image" || o.spectrum === "image")) return `center / cover no-repeat url(/api/assets/${o.asset}/thumb?size=64)`;
  if ((o.source === "original" || o.kind === "anchor") && version) return `center / cover no-repeat url(/api/layers/${layerId}/original?size=64&v=${version})`;
  if (o.source === "vignette") return `radial-gradient(ellipse closest-side, var(--c-ink) ${Math.round(o.size * (1 - o.softness) * 100)}%, var(--c-well) ${Math.round(o.size * 100)}%)`;
  return undefined;
}

/** The goals at a glance: this layer, its channels, and a wire from each channel to every goal
 * that trains it, coloured by the goal's category and as thick as its weight. Clicking a goal
 * opens its card; hovering lights the card too (they share the goal's link). */
function ObjectiveMap({ layer, objectives, hasAlpha, onOpen }: { layer: CPPNLayer; objectives: Objective[]; hasAlpha: boolean; onOpen: (id: string) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>(300);
  const chans: MapChannel[] = [...(hasAlpha ? ["r", "g", "b", "a"] : ["r", "g", "b"]), ...(objectives.some((o) => o.kind === "anchor") ? ["w"] : [])] as MapChannel[];
  const ROW = 26;
  const TILE = 34;
  const GAP = 6;
  const H = Math.max(chans.length * ROW + 4, objectives.length * (TILE + GAP) - GAP, 72);
  const cy = (k: number) => H / 2 + (k - (chans.length - 1) / 2) * ROW;
  const DOT = 86;
  const tileX = Math.max(DOT + 70, Math.round(W * 0.45));
  const ty = (k: number) => H / 2 + (k - (objectives.length - 1) / 2) * (TILE + GAP);
  const thumbH = 44;
  return (
    <div ref={ref} className="kit-omap" style={{ height: H }}>
      <svg className="kit-omap-wires" width={W} height={H}>
        {chans.map((c, k) => (
          <path key={c} className="kit-omap-feed" d={`M66 ${H / 2} C 76 ${H / 2}, 70 ${cy(k)}, ${DOT - 9} ${cy(k)}`} strokeDasharray={c === "w" ? "2 2" : undefined} />
        ))}
        {objectives.map((o, k) => (
          <g key={o.id} data-link={`obj:${o.id}`} className="kit-omap-goal" data-off={!o.enabled || undefined}>
            {mapChannels(o, hasAlpha).map((c) => {
              const y0 = cy(chans.indexOf(c));
              const x0 = DOT + 9;
              return <path key={c} d={`M${x0} ${y0} C ${x0 + 40} ${y0}, ${tileX - 40} ${ty(k)}, ${tileX} ${ty(k)}`} style={{ stroke: describeObjective(o).colour, strokeWidth: wireWidth(o.weight) }} strokeDasharray={c === "w" ? "4 3" : undefined} />;
            })}
            <foreignObject x={tileX} y={ty(k) - TILE / 2} width={W - tileX} height={TILE}>
              <button type="button" className="kit-omap-tile" onClick={() => onOpen(o.id)} {...helpAttrs(title(o), "Click to open this goal's settings below. Its wires show which of the layer's channels it trains; thicker is heavier.")}>
                <i className="kit-dot" style={{ background: describeObjective(o).colour }} />
                <GoalThumb o={o} layerId={layer.id} />
                <span>
                  {title(o)}
                  <small>
                    {describeObjective(o).anchor ? "strength" : "weight"} {fmt(o.weight)}
                  </small>
                </span>
              </button>
            </foreignObject>
          </g>
        ))}
      </svg>
      <div className="kit-omap-layer" style={{ top: H / 2 - thumbH / 2 }} {...helpAttrs("This layer", "The layer being trained. Its colours come out of the channels to the right.")}>
        <Thumb layer={layer} view="train" />
      </div>
      {chans.map((c, k) => (
        <span key={c} className="kit-omap-chan" data-chan={c} style={{ left: DOT - 9, top: cy(k) - 9 }} {...helpAttrs(c === "w" ? "Weights" : "Channel", c === "w" ? "The network's own weights: weight anchors act on these, not on the picture." : "One of the layer's channels. A wire goes to every goal that trains it.")}>
          {c.toUpperCase()}
        </span>
      ))}
    </div>
  );
}

function GoalThumb({ o, layerId }: { o: Objective; layerId: string }) {
  const thumb = useThumb(o, layerId);
  return <i className="kit-omap-thumb" style={thumb ? { background: thumb } : undefined} />;
}

function ObjectiveCard({ objective: o, index, value, layerId, hasAlpha, open, onToggle, onChange, onRemove }: { objective: Objective; index: number; value: number | undefined; layerId: string; hasAlpha: boolean; open: boolean; onToggle: () => void; onChange: (patch: Partial<Objective>, gesture?: string) => void; onRemove: () => void }) {
  const setTargetView = useApp((s) => s.setTargetView);
  const layers = useApp((s) => s.doc!.layers);
  const look = describeObjective(o);
  const thumb = useThumb(o, layerId);
  const colours = o.kind === "image" ? trainedChannels(o.channels, hasAlpha).replace("a", "").length : 3;
  const fromFile = o.source === "image" && !!o.asset;
  // the target as it is, and as each Outside choice would make it: the pictures on the choices
  const targetSrc = useAimSrc(layerId, o, 96, "clear");
  const fadeSrc = useAimSrc(layerId, o, 96, "fade");
  const replace = async () => {
    const asset = await chooseImage();
    if (asset) onChange({ asset: asset.id });
  };
  const anchored = look.anchor;
  return (
    <Card
      title={title(o)}
      dot={look.colour}
      thumb={thumb}
      badge={
        <>
          <i className="kit-series" style={{ background: `var(--c-series-${(index % SERIES) + 1})` }} {...helpAttrs("Chart line", "This goal's line on the chart above.")} />
          {anchored && <AnchorIcon />}
        </>
      }
      bar={weightBar(o.weight)}
      value={fmt(value)}
      open={open}
      onToggle={onToggle}
      off={!o.enabled}
      link={`obj:${o.id}`}
      help={`${CATEGORIES[look.category].label}. ${look.help} The bar is its ${anchored ? "strength" : "weight"}; the number is its loss now.`}
      actions={
        <>
          <Toggle label="On" checked={o.enabled} onChange={(enabled) => onChange({ enabled })} />
          <IconButton title="Remove this objective" onClick={onRemove}>
            <TrashIcon />
          </IconButton>
        </>
      }
    >
      <div className="objective-body">
        {fromFile && (o.kind !== "spectral" || o.spectrum === "image") && <Placement objective={o} onReplace={replace} />}
        <div className="objective-fields">
          {o.source === "layers" && (
            <div className="objective-note">
              <TargetPicture layerId={layerId} objective={o} />
              <p className="hint">Trains toward the layers marked as target (the target icon in the layer list), as you arranged them. Where they leave the canvas empty, this layer is free.</p>
              <Button onClick={() => setTargetView("target")} title="Show only the target layers on the canvas">
                Show the target
              </Button>
            </div>
          )}
          {o.kind === "image" && (o.source === "layer" || o.source === "original") && (
            <Select
              label="Aim at"
              value={o.source === "original" ? "" : (o.layer ?? "")}
              options={[
                { value: "", label: "This layer's original" },
                ...layers.filter((l) => l.id !== layerId).map((l) => ({ value: l.id, label: l.name })).reverse(),
                ...(o.source === "layer" && !layers.some((l) => l.id === o.layer) ? [{ value: o.layer ?? "?", label: "A layer that is gone" }] : []),
              ]}
              onChange={(id) => onChange(id ? { source: "layer", layer: id } : { source: "original", layer: null })}
            />
          )}
          {o.kind === "image" && o.source === "layer" && (
            <div className="objective-note">
              <TargetPicture layerId={layerId} objective={o} />
              <p className="hint">Trains toward that layer as it looks now, whether or not it is showing.</p>
            </div>
          )}
          {o.kind === "image" && o.source === "original" && <Original layerId={layerId}>The picture this layer made before training. Unlike keeping its look, this holds every pixel in place.</Original>}
          {o.kind === "image" && o.source === "vignette" && (
            <>
              <div className="placement">
                <VignettePreview size={o.size} softness={o.softness} />
                <p className="hint">Light is where the layer stays, dark is where it fades away. The network learns the fade, so its edge follows the picture rather than a clean oval.</p>
              </div>
              <Setting spec={OBJECTIVE.size} value={o.size} onChange={(size, g) => onChange({ size }, g)} />
              <Setting spec={OBJECTIVE.softness} value={o.softness} onChange={(softness, g) => onChange({ softness }, g)} />
            </>
          )}
          {o.kind !== "image" && o.source === "original" && (
            <Original layerId={layerId}>
              This is the picture being kept. Its textures and colours are compared with the layer as it trains, not where things are, so the layout can follow your target while the look stays. The number above is how far the look has drifted: 0 is identical.
            </Original>
          )}
          {o.kind === "anchor" && (
            <Original layerId={layerId}>
              This is the picture being kept. Here the network itself is held: the further its weights move from the ones that made this picture, the more it costs. The number above is how far they have moved: 0 is untouched.
            </Original>
          )}
          <Setting spec={OBJECTIVE.weight} label={anchored ? "Strength" : "Weight"} value={o.weight} onChange={(weight, g) => onChange({ weight }, g)} />
          {o.kind === "image" && <ChannelChips channels={o.channels} hasAlpha={hasAlpha} onChange={(channels) => onChange({ channels })} />}
          {o.kind === "image" && o.source !== "vignette" && trainedChannels(o.channels, hasAlpha).includes("a") && (
            <>
              <Setting spec={OBJECTIVE.outside} value={o.outside} options={outsideOptions({ free: targetSrc, clear: targetSrc, fade: fadeSrc })} onChange={(outside) => onChange({ outside })} />
              {o.outside === "fade" && <AimPreview layerId={layerId} objective={o} />}
              {o.outside === "fade" && (
                <>
                  <Setting spec={OBJECTIVE.feather} link="fade:feather" value={o.feather} onChange={(feather, g) => onChange({ feather }, g)} />
                  <Setting spec={OBJECTIVE.edge} link="fade:edge" value={o.edge} onChange={(edge, g) => onChange({ edge }, g)} />
                </>
              )}
            </>
          )}
          {o.kind === "image" && o.channels === "a" && !hasAlpha && <p className="hint">This layer has no transparency to train. Set its output to RGBA in the Network tab; that starts its network again.</p>}
          {o.kind === "image" && (
            <div className="kit-with-pic">
              <Setting spec={OBJECTIVE.detail} value={o.detail} onChange={(detail, g) => onChange({ detail }, g)} />
              <DetailPicture src={targetSrc} detail={o.detail} />
            </div>
          )}
          {o.kind === "image" && colours === 3 && (
            <>
              <StructureFilter />
              <Setting spec={OBJECTIVE.metric} value={o.metric} options={compareOptions(targetSrc)} onChange={(metric) => onChange({ metric })} />
              {o.metric !== "ssim" && <Setting spec={OBJECTIVE.match_contrast} value={o.match_contrast} onChange={(match_contrast) => onChange({ match_contrast })} />}
            </>
          )}
          {o.kind === "spectral" && o.source === "image" && (
            <>
              <Segmented
                label="Aim for"
                value={o.spectrum}
                options={[
                  { value: "slope", label: "A falloff" },
                  { value: "image", label: "An image's" },
                ]}
                onChange={async (spectrum) => {
                  if (spectrum === "image" && !o.asset) {
                    const asset = await chooseImage();
                    if (asset) onChange({ spectrum, asset: asset.id });
                  } else onChange({ spectrum });
                }}
              />
              {o.spectrum === "slope" && <Setting spec={OBJECTIVE.beta} value={o.beta} onChange={(beta, g) => onChange({ beta }, g)} />}
            </>
          )}
          {o.kind === "style" && (
            <Block label="Texture sizes" help="A look is compared at five sizes of detail, from the finest grain to the largest shapes. Drag a bar up to make that size count more; 0 leaves it out. Right-click a bar: back to 1.">
              <Bars
                values={o.style_weights}
                min={0}
                max={4}
                base={0}
                resetTo={1}
                height={36}
                label="Texture size"
                help="How much this size of texture counts. Drag up or down; right-click: back to 1."
                labels={["Finest", "Fine", "Medium", "Large", "Largest"]}
                onChange={(i, v, g) => onChange({ style_weights: o.style_weights.map((w, j) => (j === i ? v : w)) }, g)}
              />
            </Block>
          )}
          {fromFile && (o.kind === "image" || o.kind === "style" || o.spectrum === "image") && <Setting spec={OBJECTIVE.fit} value={o.fit} onChange={(fit) => onChange({ fit })} />}
        </div>
      </div>
    </Card>
  );
}

/** Ways to add a goal: a row for each kind of comparison, new targets on the left, anchors to
 * where the layer started on the right. */
function AddGrid({ onAdd, disabled }: { onAdd: (item: AddItem) => void; disabled: (item: AddItem) => boolean }) {
  const rows = (Object.keys(CATEGORIES) as Category[]).filter((c) => ADD_ITEMS.some((i) => i.category === c));
  const cell = (c: Category, anchor: boolean) => (
    <div className="kit-add-cell" style={{ "--cols": anchor ? 1 : 2 } as React.CSSProperties}>
      {ADD_ITEMS.filter((i) => i.category === c && i.anchor === anchor).map((item) => (
        <button key={item.label} type="button" className="kit-add" disabled={disabled(item)} onClick={() => onAdd(item)} {...helpAttrs(item.label, item.help)}>
          <i style={{ background: CATEGORIES[c].colour }} />
          <span>{item.label}</span>
          {anchor && <AnchorIcon />}
        </button>
      ))}
    </div>
  );
  return (
    <div className="kit-addgrid">
      <span />
      <span className="kit-addgrid-head">Toward something new</span>
      <span className="kit-addgrid-head">Anchor to the start</span>
      {rows.map((c) => (
        <Fragment key={c}>
          <span className="kit-addgrid-row" data-link={`cat:${c}`} {...helpAttrs(CATEGORIES[c].label, CATEGORIES[c].help)}>
            {CATEGORIES[c].label}
          </span>
          {cell(c, false)}
          {cell(c, true)}
        </Fragment>
      ))}
    </div>
  );
}

/** The learning rate over a run on a log scale: where it starts, how it steps down, where it
 * stops and where this layer is. Lays out in real pixels at the panel's width; the powers of ten
 * sit in a gutter at the left and the steps on a line of their own under the plot. */
function LrSchedule({ lr, decay, every, maxSteps, step }: { lr: number; decay: number; every: number; maxSteps: number; step: number }) {
  const [ref, width] = useWidth<SVGSVGElement>();
  const GUT = 30;
  const PLOT = 76;
  const H = PLOT + 14;
  const p = lrPlan({ lr, decay, every, maxSteps });
  const W = width - GUT;
  const x = (s: number) => GUT + (s / p.span) * W;
  const y = (v: number) => 4 + (PLOT - 8) * (1 - (Math.log10(v) - p.lo) / (p.hi - p.lo || 1));
  const end = p.stop ?? p.span;
  let d = `M${x(0)} ${y(lr)}`;
  for (const s of p.steps.slice(1)) d += ` H${x(s.at)} V${y(s.lr)}`;
  d += ` H${x(end)}`;
  const steps = (n: number) => (n >= 1000 ? `${+(n / 1000).toPrecision(2)}k` : String(Math.round(n)));
  return (
    <svg ref={ref} className="kit-lr" width="100%" height={H} viewBox={`0 0 ${width} ${H}`}>
      {p.decades.map((e) => (
        <g key={e}>
          <line className="kit-lr-grid" x1={GUT} x2={width} y1={y(10 ** e)} y2={y(10 ** e)} />
          <text x={GUT - 4} y={y(10 ** e) + 3} textAnchor="end">
            1e{e}
          </text>
        </g>
      ))}
      <path className="kit-lr-fill" d={`${d} V${PLOT} H${x(0)} Z`} />
      <path className="kit-lr-line" d={d} />
      {p.stop && <line className="kit-lr-stop" x1={x(p.stop)} x2={x(p.stop)} y1={0} y2={PLOT} />}
      {step > 0 && step < end && <line className="kit-lr-now" x1={x(step)} x2={x(step)} y1={0} y2={PLOT} />}
      <text x={GUT} y={H - 2}>
        0
      </text>
      <text x={width} y={H - 2} textAnchor="end">
        {p.stop ? `stop at ${steps(p.stop)} steps` : `${steps(p.span)} steps, then on until you stop it`}
      </text>
    </svg>
  );
}

/** The settings the schedule explains, with the schedule over them while one is under the mouse or
 * being dragged (docs/ui-style.md: a picture of several settings together shows when it helps). */
function LrGroup({ children, chart }: { children: ReactNode; chart: ReactNode }) {
  const [hover, setHover] = useState(false);
  const [drag, setDrag] = useState(false);
  useEffect(() => {
    if (!drag) return;
    const up = () => setDrag(false);
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, [drag]);
  return (
    <div className="kit-lr-group" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)} onPointerDown={() => setDrag(true)}>
      {(hover || drag) && (
        <div className="kit-lr-pop">
          <div className="kit-lr-title">Learning rate over the run</div>
          {chart}
        </div>
      )}
      {children}
    </div>
  );
}

export function TrainTab({ layer }: { layer: CPPNLayer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const notify = useApp((s) => s.notify);
  const status = useApp((s) => (s.training && s.training.layer === layer.id ? s.training : null));
  const other = useApp((s) => (s.training && s.training.layer !== layer.id && s.training.status === "running" ? s.training.layer : null));
  const live = useApp((s) => (s.training?.layer === layer.id ? s.trainHistory : null));
  const liveEvents = useApp((s) => (s.training?.layer === layer.id ? s.trainEvents : null));
  const leftOff = useApp((s) => s.trainStates[layer.id] ?? 0);
  // The chart of a layer that is not the one training (another layer is, or the project was just
  // opened) comes from the engine, which keeps every layer's history with its training state.
  const [kept, setKept] = useState<{ history: HistoryRow[]; events: TrainEvent[] }>(KEPT_NONE);
  useEffect(() => {
    if (live || !leftOff) return setKept(KEPT_NONE);
    let current = true;
    fetch(`/api/layers/${layer.id}/history`)
      .then((r) => r.json())
      .then((got: { history: HistoryRow[]; events?: TrainEvent[] }) => current && setKept({ history: got.history, events: got.events ?? [] }))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [layer.id, leftOff, live === null]);
  const history = live ?? kept.history;
  const events = liveEvents ?? kept.events;
  const caps = useApp((s) => s.trainCaps);
  const spec: TrainSpec = layer.train ?? DEFAULT_TRAIN;
  const set = (props: Partial<TrainSpec>, gesture?: string) => sendCmd({ op: "set_train", id: layer.id, props }, gesture);
  const setObjective = (id: string, patch: Partial<Objective>, gesture?: string) => set({ objectives: spec.objectives.map((o) => (o.id === id ? { ...o, ...patch } : o)) }, gesture);
  const run = (action: "start" | "pause" | "resume" | "stop") => send({ type: "train", action, layer: layer.id });

  const others = useApp((s) => s.doc!.layers).filter((l) => l.id !== layer.id);
  // a card starts folded, except the one just added and a lone goal
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const add = async (item: AddItem) => {
    if (item.needs === "style" && !caps.style) notify("The style model (VGG19, 548 MB) will be downloaded the first time this objective runs.");
    if (item.needs === "alpha" && layer.net.output !== "rgba") notify("A fade needs transparency. Set this layer's output to RGBA in the Network tab first; that starts its network again.");
    let asset: string | null = null;
    if (item.pick) {
      const got = await chooseImage();
      if (!got) return;
      asset = got.id;
    }
    // the newest other layer first
    const objective = item.make({ asset, layer: others[others.length - 1]?.id ?? null });
    setOpenIds((ids) => ({ ...ids, [objective.id]: true }));
    set({ objectives: [...spec.objectives, objective] });
  };

  const state = status?.status ?? "idle";
  // the patches a step looks at: an example while idle, the last step's while this layer trains
  const [hotPatch, setHotPatch] = useState<number | null>(null);
  const patchKey = JSON.stringify([spec.resolution, spec.sampling, spec.patches, spec.patch_size, spec.patch_min, spec.patch_max, spec.emphasis, spec.mask_aware, spec.objectives, layer.mask, layer.transform, layer.net.output]);
  const patches = usePatches(layer.id, patchKey, spec.sampling === "patches", state === "running");
  const ready = spec.objectives.some((o) => o.enabled && o.weight > 0);
  return (
    <>
      <Section title="Run">
        <div className="row run-row">
          {state === "running" ? (
            <Button kind="primary" onClick={() => run("pause")}>
              Pause
            </Button>
          ) : state === "paused" ? (
            <Button kind="primary" onClick={() => run("resume")}>
              Resume
            </Button>
          ) : (
            <Button
              kind="primary"
              disabled={!ready}
              onClick={() => run("start")}
              title={!ready ? "Add an objective first" : leftOff ? "Carry on from where this layer's training stopped: same optimiser state, same place in the learning-rate schedule" : "Train this layer toward its objectives"}
            >
              {leftOff ? "Continue training" : "Start training"}
            </Button>
          )}
          {state !== "running" && state !== "paused" && leftOff > 0 && (
            <Button onClick={() => send({ type: "train", action: "reset", layer: layer.id })} title="Forget where training left off: the next run starts at the full learning rate with a new optimiser and an empty chart. The picture is not changed, but a fresh start on a trained layer shakes it up.">
              Start fresh
            </Button>
          )}
          {(state === "running" || state === "paused") && <Button onClick={() => run("stop")}>Stop</Button>}
          <span className="run-stats">
            {status ? (
              <>
                <b>{status.step}</b> steps{state === "running" && status.stepsPerSec ? `, ${Math.round(status.stepsPerSec)} a second` : ""}
              </>
            ) : layer.trained_steps > 0 ? (
              `Trained for ${layer.trained_steps} steps`
            ) : (
              "Not trained yet"
            )}
          </span>
        </div>
        {status?.message && <p className="hint run-message">{status.message}</p>}
        {state === "stopped" && status?.fitsResolution && spec.resolution > status.fitsResolution && (
          <div className="run-row">
            <Button
              kind="primary"
              onClick={() => {
                set({ resolution: status.fitsResolution! });
                run("start");
              }}
              title="Lower this layer's training resolution to one that fits in video memory, and carry on training"
            >
              Train at {status.fitsResolution}
            </Button>
          </div>
        )}
        {other && <p className="hint">Another layer is training. Starting here stops that run.</p>}
        <LossChart history={history} objectives={spec.objectives} events={events} />
        <div className="legend">
          <span>
            <span className="series-dot" style={{ background: "var(--c-ink)" }} />
            Total {fmt(status?.losses.total)}
          </span>
          {status && <span>Learning rate {fmt(status.lr)}</span>}
        </div>
        <p className="hint">Each run is one undo step. Everything below can be changed while it runs.</p>
      </Section>

      <Section title="Objectives">
        {spec.objectives.length === 0 ? (
          <p className="hint">Choose what this layer should learn. Several goals are added together by their weights.</p>
        ) : (
          <>
            <ObjectiveMap
              layer={layer}
              objectives={spec.objectives}
              hasAlpha={layer.net.output === "rgba"}
              onOpen={(id) => {
                setOpenIds((ids) => ({ ...ids, [id]: true }));
                requestAnimationFrame(() => document.querySelector(`.kit-card[data-link="obj:${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
              }}
            />
            <CategoryLegend only={[...new Set(spec.objectives.map((o) => describeObjective(o).category))]} />
          </>
        )}
        {spec.objectives.map((o, i) => (
          <ObjectiveCard
            key={o.id}
            objective={o}
            index={i}
            value={status?.losses.objectives[o.id]}
            layerId={layer.id}
            hasAlpha={layer.net.output === "rgba"}
            open={openIds[o.id] ?? spec.objectives.length === 1}
            onToggle={() => setOpenIds((ids) => ({ ...ids, [o.id]: !(ids[o.id] ?? spec.objectives.length === 1) }))}
            onChange={(patch, gesture) => setObjective(o.id, patch, gesture)}
            onRemove={() => set({ objectives: spec.objectives.filter((x) => x.id !== o.id) })}
          />
        ))}
        <AddGrid onAdd={add} disabled={(item) => item.needs === "other-layer" && others.length === 0} />
      </Section>

      <Section title="Learning">
        <LrGroup chart={<LrSchedule lr={spec.lr} decay={spec.lr_decay} every={spec.decay_every} maxSteps={spec.max_steps} step={status?.step ?? leftOff} />}>
          <Setting spec={TRAIN.lr} value={spec.lr} onChange={(lr, g) => set({ lr }, g)} />
          <Setting spec={TRAIN.lr_decay} value={spec.lr_decay} onChange={(lr_decay, g) => set({ lr_decay }, g)} />
          {spec.lr_decay < 1 && <Setting spec={TRAIN.decay_every} value={spec.decay_every} onChange={(decay_every, g) => set({ decay_every: Math.max(1, Math.round(decay_every)) }, g)} />}
          <div {...helpAttrs("Stop after", "How many steps a run takes. 0 trains until you stop it.")}>
            <NumberField label="Stop after" resetTo={0} value={spec.max_steps} digits={0} suffix=" steps" onCommit={(v) => set({ max_steps: Math.max(0, Math.round(v)) })} />
          </div>
        </LrGroup>
        <Setting spec={TRAIN.optimizer} value={spec.optimizer} onChange={(optimizer) => set({ optimizer: optimizer as TrainSpec["optimizer"] })} />
        <Setting spec={TRAIN.grad_norm} value={spec.grad_norm} onChange={(grad_norm) => set({ grad_norm })} />
        <Setting spec={TRAIN.freeze_readout} value={spec.trainable === "freeze_readout"} onChange={(on) => set({ trainable: on ? "freeze_readout" : "all" })} />
      </Section>

      <Section title="Sampling">
        <SamplingPicture layer={layer} spec={spec} boxes={patches?.boxes} hot={hotPatch} />
        {spec.sampling === "patches" && <PatchStrip patches={patches} hot={hotPatch} onHot={setHotPatch} />}
        <Setting spec={TRAIN.resolution} value={spec.resolution} onChange={(resolution) => set({ resolution })} />
        <Setting spec={TRAIN.sampling} value={spec.sampling} onChange={(sampling) => set({ sampling: sampling as TrainSpec["sampling"] })} />
        {spec.sampling === "patches" && (
          <>
            <Setting spec={TRAIN.patches} value={spec.patches} onChange={(n, g) => set({ patches: Math.round(n) }, g)} />
            <Setting spec={TRAIN.patch_min} value={spec.patch_min} onChange={(v, g) => set({ patch_min: v, patch_max: Math.max(v, spec.patch_max) }, g)} />
            <Setting spec={TRAIN.patch_max} value={spec.patch_max} onChange={(v, g) => set({ patch_max: v, patch_min: Math.min(v, spec.patch_min) }, g)} />
            <Setting spec={TRAIN.patch_size} value={spec.patch_size} onChange={(patch_size) => set({ patch_size })} />
            <Setting spec={TRAIN.emphasis} value={spec.emphasis} onChange={(emphasis, g) => set({ emphasis }, g)} />
          </>
        )}
        {spec.sampling === "scatter" && (
          <>
            <Setting spec={TRAIN.emphasis} value={spec.emphasis} onChange={(emphasis, g) => set({ emphasis }, g)} />
            <PointsPerStep layer={layer} spec={spec} onChange={(points, g) => set({ points }, g)} />
          </>
        )}
        <Setting spec={TRAIN.z_noise} value={spec.z_noise} onChange={(z_noise, g) => set({ z_noise }, g)} />
        <Setting spec={TRAIN.coord_noise} value={spec.coord_noise} onChange={(coord_noise, g) => set({ coord_noise }, g)} />
        <Setting spec={TRAIN.mask_aware} value={spec.mask_aware} onChange={(mask_aware) => set({ mask_aware })} />
        <NumberField label="Repaint every" resetTo={DEFAULT_TRAIN.preview_every} value={spec.preview_every} digits={0} suffix=" steps" onCommit={(v) => set({ preview_every: Math.max(1, Math.round(v)) })} />
      </Section>
    </>
  );
}

/** How many scattered points a step compares: a slider that ends at what the video memory holds,
 * with the even grid's count as its resting place. */
function PointsPerStep({ layer, spec, onChange }: { layer: CPPNLayer; spec: TrainSpec; onChange: (points: number, gesture?: string) => void }) {
  const canvas = useApp((s) => s.doc!.canvas);
  const vramTotal = useApp((s) => s.status?.vramTotal ?? 0);
  const g = trainingGrid(spec.resolution, canvas.width_px / canvas.height_px);
  const evenGrid = g.w * g.h;
  const shown = shownPoints(spec.points, evenGrid);
  const top = Math.max(maxPoints(layer.net, vramTotal), shown);
  const times = shown / evenGrid;
  return (
    <>
      <Slider label={TRAIN.scatter_points.label} help={TRAIN.scatter_points.help} value={shown} min={TRAIN.scatter_points.min} max={top} log digits={0} resetTo={evenGrid} onChange={(v, gesture) => onChange(storedPoints(v, evenGrid), gesture)} />
      <div className="row points-note">
        <Button onClick={() => onChange(0)} disabled={spec.points === 0} help="Use as many points as the even grid has pixels at this resolution, and keep following it when the resolution changes.">
          Same as the grid
        </Button>
        <span className="hint">
          {spec.points === 0 ? `${evenGrid.toLocaleString()} points, as many as the ${g.w} × ${g.h} grid` : `${times >= 10 ? times.toFixed(0) : times.toFixed(1)}× the grid's ${evenGrid.toLocaleString()}`}
        </span>
      </div>
    </>
  );
}

/** Where a training step looks, drawn over the target: the even grid, the box Area fits it to,
 * or the points Scatter draws, dimmed where a mask hides them. Asked of the engine, so it is
 * what the trainer will really do. */
type PatchBoxes = { boxes?: Patches["boxes"]; hot?: number | null }; // the patches a step looks at, drawn on the picture

function SamplingPicture({ layer, spec, ...marks }: { layer: CPPNLayer; spec: TrainSpec } & PatchBoxes) {
  const o = spec.objectives.find((x) => x.kind === "image" && x.enabled && x.weight > 0);
  return o ? <SamplingOnAim layer={layer} spec={spec} objective={o} {...marks} /> : <SamplingView layer={layer} spec={spec} src={null} {...marks} />;
}

function SamplingOnAim({ layer, spec, objective, ...marks }: { layer: CPPNLayer; spec: TrainSpec; objective: Objective } & PatchBoxes) {
  return <SamplingView layer={layer} spec={spec} src={useAimSrc(layer.id, objective, 320, "clear")} {...marks} />;
}

function SamplingView({ layer, spec, src, boxes, hot }: { layer: CPPNLayer; spec: TrainSpec; src: string | null } & PatchBoxes) {
  const canvas = useApp((s) => s.doc!.canvas);
  const others = useApp((s) => othersKey(s.doc!, s.renderKeys, s.maskKeys, layer.id));
  const aspect = canvas.width_px / canvas.height_px;
  const masked = spec.mask_aware && !!layer.mask;
  const maskKey = hashKey(JSON.stringify([layer.mask, layer.transform]));
  const key = JSON.stringify([spec.resolution, spec.sampling, spec.emphasis, spec.points, spec.mask_aware, spec.objectives, layer.mask, layer.transform, layer.net.output, canvas.width_px, canvas.height_px, others]);
  const [samples, setSamples] = useState<Samples | null>(null);
  // Scattered points are drawn afresh every step: while this layer trains, the picture keeps
  // asking for the ones the last step really used, so they move as the training does.
  const moving = useApp((s) => s.training?.layer === layer.id && s.training.status === "running") && spec.sampling === "scatter";
  useEffect(() => {
    let live = true;
    let busy = false;
    const ask = () => {
      if (busy) return; // the engine is still answering the last one
      busy = true;
      fetch(`/api/layers/${layer.id}/samples?most=600`)
        .then((r) => (r.ok ? r.json() : null))
        .then((got) => live && setSamples(got))
        .catch(() => live && setSamples(null))
        .finally(() => (busy = false));
    };
    const t = setTimeout(ask, 200);
    const again = moving ? setInterval(ask, 500) : 0;
    return () => {
      live = false;
      clearTimeout(t);
      if (again) clearInterval(again);
    };
  }, [layer.id, key, moving]);
  const [ref, W] = useWidth<HTMLDivElement>(300);
  const H = Math.min(200, Math.round(W / aspect));
  const w = Math.round(H * aspect);
  const g = trainingGrid(spec.resolution, aspect);
  const s: Samples = samples ?? { sampling: "grid", grid: [g.w, g.h], box: [0, 0, 1, 1], count: 0, points: [] };
  const { dots, every } = s.sampling === "scatter" ? { dots: s.points, every: 1 } : gridDots(s.box, s.grid[0], s.grid[1], spec.coord_noise);
  const cell = ((s.box[2] - s.box[0]) * w) / Math.ceil(s.grid[0] / every);
  const r = s.sampling === "scatter" ? 1.1 : Math.min(2.2, Math.max(0.8, cell / 5));
  const id = `kit-sample-mask-${layer.id}`;
  const patchy = spec.sampling === "patches"; // the patches are what to look at: the grid's dots would only hide them
  const drawn = dots.map(([x, y], i) => <circle key={i} cx={x * w} cy={y * H} r={r} />);
  const [x0, y0, x1, y1] = s.box;
  const help = "Where each training step compares the layer with its targets, drawn over the first picture goal. Resolution sets how many pixels, Look at where they go, Position noise how much they move, and the mask option hides what the mask hides.";
  return (
    <div ref={ref} className="kit-samples-wrap">
      <div className="kit-samples" style={{ width: w, height: H }} {...helpAttrs("Sampling", help)}>
        <svg width={w} height={H}>
          {src && <image href={src} width={w} height={H} preserveAspectRatio="none" />}
          {masked && (
            <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={H}>
              <image href={`/api/layers/${layer.id}/mask?size=256&v=${maskKey}`} width={w} height={H} preserveAspectRatio="none" />
            </mask>
          )}
          {s.sampling === "area" && <rect className="kit-samples-box" x={x0 * w} y={y0 * H} width={(x1 - x0) * w} height={(y1 - y0) * H} />}
          {!patchy && <g className={masked ? "kit-samples-dots kit-samples-hidden" : "kit-samples-dots"}>{drawn}</g>}
          {boxes?.map(([bx0, by0, bx1, by1], i) => (
            <rect key={i} className="patch-box" data-hot={hot === i || undefined} x={bx0 * w} y={by0 * H} width={Math.max(1, (bx1 - bx0) * w)} height={Math.max(1, (by1 - by0) * H)} />
          ))}
          {masked && !patchy && (
            <g className="kit-samples-dots" mask={`url(#${id})`}>
              {drawn}
            </g>
          )}
        </svg>
      </div>
      {patchy ? <p className="hint">{`Every step looks at the whole canvas at ${g.w} × ${g.h} pixels, and at the patches drawn here.`}</p> : samples && <p className="hint">{samplingHint(samples, every, masked)}</p>}
    </div>
  );
}

const KEPT_NONE: { history: HistoryRow[]; events: TrainEvent[] } = { history: [], events: [] };
