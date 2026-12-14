// Training a CPPN layer: what to aim for, how fast to learn, and a live view of the losses.
// Settings are ordinary document edits; the engine re-reads them every few milliseconds, so
// everything here can be changed while a run is going.
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { chooseImage, send } from "../net/socket";
import { DEFAULT_TRAIN, newObjective, type CPPNLayer, type HistoryRow, type Objective, type TrainSpec } from "../protocol";
import { toggleChannel, trainedChannels } from "../channels";
import { useApp } from "../state/store";
import { Button, IconButton, NumberField, Section, Segmented, Select, Slider, Toggle } from "./controls";
import { TrashIcon } from "./icons";
import { CheckedPicture, FadeProfile, Setting } from "../kit";
import { TRAIN } from "../settings/train";

const KIND_LABEL: Record<Objective["kind"], string> = { image: "Match an image", style: "Match a style", spectral: "Match a spectrum", text: "Match a description", anchor: "Stay near the original weights" };

function title(o: Objective): string {
  if (o.kind === "image" && o.source === "vignette") return o.channels === "a" ? "Fade out toward the edges" : "Match a vignette";
  if (o.kind === "image" && o.source === "layer") return o.channels === "a" ? "Take transparency from a layer" : "Match a layer";
  if (o.kind === "image" && o.source === "original") return "Match the original picture";
  if (o.source === "layers") return o.kind === "image" ? "Match the target layers" : o.kind === "style" ? "Match the target layers' style" : "Match the target layers' spectrum";
  if (o.source === "original") return o.kind === "style" ? "Keep the original look" : "Keep the original spectrum";
  return KIND_LABEL[o.kind];
}

/** The layer's "original": the picture it made when training first began (until replaced), shown so it is clear what is being kept. */
function Original({ layerId, children }: { layerId: string; children: ReactNode }) {
  const version = useApp((s) => s.anchors[layerId]);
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
 */
function LossChart({ history, objectives }: { history: HistoryRow[]; objectives: Objective[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useApp((s) => s.theme);
  const [hover, setHover] = useState<number | null>(null); // x in CSS pixels
  const [readout, setReadout] = useState<HistoryRow | null>(null);
  const pad = { l: 40, r: 8, t: 14, b: 20 };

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
    let lo = Infinity;
    let hi = -Infinity;
    for (const row of history) {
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
    const x0 = history[0][0];
    const x1 = Math.max(history[history.length - 1][0], x0 + 1);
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
    for (let i = 1; i < history.length; i++) {
      const before = history[i - 1][3];
      const now = history[i][3];
      if (before === undefined || now === undefined || Math.abs(now - before) <= 1e-12 * Math.abs(before)) continue;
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

    for (const s of [...series].reverse()) {
      g.strokeStyle = s.colour;
      g.lineWidth = s.width;
      g.beginPath();
      let pen = false;
      for (const row of history) {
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

    // the step under the pointer
    if (hover !== null && hover >= left && hover <= right) {
      const want = x0 + ((hover - left) / (right - left)) * (x1 - x0);
      let best = history[0];
      for (const row of history) if (Math.abs(row[0] - want) < Math.abs(best[0] - want)) best = row;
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
  }, [history, objectives, theme, hover]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <canvas
        ref={ref}
        className="loss-chart"
        onPointerMove={(e) => setHover(e.clientX - e.currentTarget.getBoundingClientRect().left)}
        onPointerLeave={() => setHover(null)}
      />
      <div className="legend">
        {readout ? (
          <>
            <span>
              Step <b>{readout[0]}</b>
            </span>
            <span>Total {fmt(readout[1])}</span>
            {readout[3] !== undefined && <span>lr {fmt(readout[3])}</span>}
          </>
        ) : (
          <span className="legend-hint">Point at the chart to read a step. Dashed lines mark learning-rate changes.</span>
        )}
      </div>
    </>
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
  const gridW = aspect >= 1 ? resolution : Math.max(8, Math.round(resolution * aspect));
  const gridH = aspect >= 1 ? Math.max(8, Math.round(resolution / aspect)) : resolution;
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

const CHANNELS: [string, string, string][] = [
  ["r", "R", "Red"],
  ["g", "G", "Green"],
  ["b", "B", "Blue"],
  ["a", "A", "Transparency"],
];

/** Which of the layer's outputs this objective trains. Two objectives with different outputs can aim at different things. */
function ChannelChips({ channels, hasAlpha, onChange }: { channels: string; hasAlpha: boolean; onChange: (channels: string) => void }) {
  const on = trainedChannels(channels, hasAlpha);
  return (
    <div className="field" title="The outputs of this layer that this objective trains. Give two objectives different outputs to aim them at different things: colour at one picture, transparency at another.">
      <span className="field-label">Trains</span>
      <div className="segmented chips" onContextMenu={(e) => (e.preventDefault(), channels && onChange(""))}>
        {CHANNELS.map(([key, letter, name]) => (
          <button
            type="button"
            key={key}
            aria-pressed={on.includes(key)}
            disabled={key === "a" && !hasAlpha}
            title={key === "a" && !hasAlpha ? "This layer has no transparency. Set its output to RGBA in the Network tab (that starts its network again)." : name}
            onClick={() => onChange(toggleChannel(channels, key, hasAlpha))}
          >
            {letter}
          </button>
        ))}
      </div>
    </div>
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
  // anything that changes the aim: the objective, the canvas, the other layers, the kept original
  const key = useApp((s) =>
    JSON.stringify([o.source, o.asset, o.fit, o.layer, o.outside, o.feather, o.edge, o.channels, canvas.width_px, canvas.height_px, s.anchors[layerId], Object.entries(s.renderKeys).filter(([id]) => id !== layerId)]),
  );
  const aspect = canvas.width_px / canvas.height_px;
  const src = `/api/layers/${layerId}/aim/${o.id}?size=240&v=${hashKey(key)}`;
  const help = o.outside === "fade" ? "What this layer is trained toward: the target, fading out around its outline. The checks show where it is asked to be see-through; grey is where it keeps its own colours." : "What this layer is trained toward: the target, and see-through wherever the checks show.";
  return (
    <div className="kit-fade-row">
      <CheckedPicture src={src} aspect={aspect} width={aspect >= 1 ? 120 : Math.round(120 * aspect)} help={help} />
      {o.outside === "fade" && <FadeProfile feather={o.feather} edge={o.edge} />}
    </div>
  );
}

function hashKey(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function ObjectiveCard({ objective: o, index, value, layerId, hasAlpha, onChange, onRemove }: { objective: Objective; index: number; value: number | undefined; layerId: string; hasAlpha: boolean; onChange: (patch: Partial<Objective>, gesture?: string) => void; onRemove: () => void }) {
  const setTargetView = useApp((s) => s.setTargetView);
  const layers = useApp((s) => s.doc!.layers);
  const colours = o.kind === "image" ? trainedChannels(o.channels, hasAlpha).replace("a", "").length : 3;
  const fromFile = o.source === "image" && !!o.asset;
  const replace = async () => {
    const asset = await chooseImage();
    if (asset) onChange({ asset: asset.id });
  };
  return (
    <div className="objective" data-off={!o.enabled || undefined}>
      <header className="objective-head">
        <span className="series-dot" style={{ background: `var(--c-series-${(index % SERIES) + 1})` }} />
        <span className="objective-title">{title(o)}</span>
        <span className="objective-value">{fmt(value)}</span>
        <Toggle label="On" checked={o.enabled} onChange={(enabled) => onChange({ enabled })} />
        <IconButton title="Remove this objective" onClick={onRemove}>
          <TrashIcon />
        </IconButton>
      </header>
      <div className="objective-body">
        {fromFile && (o.kind !== "spectral" || o.spectrum === "image") && <Placement objective={o} onReplace={replace} />}
        <div className="objective-fields">
          {o.source === "layers" && (
            <div className="objective-note">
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
          {o.kind === "image" && o.source === "layer" && <p className="hint">Trains toward that layer as it looks now, whether or not it is showing.</p>}
          {o.kind === "image" && o.source === "original" && <Original layerId={layerId}>The picture this layer made before training. Unlike keeping its look, this holds every pixel in place.</Original>}
          {o.kind === "image" && o.source === "vignette" && (
            <div className="placement">
              <VignettePreview size={o.size} softness={o.softness} />
              <p className="hint">Light is where the layer stays, dark is where it fades away. The network learns the fade, so its edge follows the picture rather than a clean oval.</p>
            </div>
          )}
          {o.kind === "image" && o.source === "vignette" && (
            <>
              <Slider label="Size" resetTo={0.8} value={o.size} min={0.1} max={1.5} displayScale={100} digits={0} suffix="%" onChange={(size, g) => onChange({ size }, g)} />
              <Slider label="Softness" resetTo={0.5} value={o.softness} min={0} max={1} displayScale={100} digits={0} suffix="%" onChange={(softness, g) => onChange({ softness }, g)} />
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
          <Slider label={o.source === "original" || o.kind === "anchor" ? "Strength" : "Weight"} resetTo={1} value={o.weight} min={0.001} max={1000} log digits={3} onChange={(weight, g) => onChange({ weight }, g)} />
          {o.kind === "image" && <ChannelChips channels={o.channels} hasAlpha={hasAlpha} onChange={(channels) => onChange({ channels })} />}
          {o.kind === "image" && o.source !== "vignette" && trainedChannels(o.channels, hasAlpha).includes("a") && (
            <>
              <span title="The alpha this layer is trained to where the target is empty. Ignore: unconstrained, like its colour there. Transparent: alpha 0. Feathered: opaque on the target, fading to transparent around its outline.">
                <Segmented
                  label="Outside target"
                  value={o.outside}
                  resetTo="free"
                  options={[
                    { value: "free", label: "Ignore" },
                    { value: "clear", label: "Transparent" },
                    { value: "fade", label: "Feathered" },
                  ]}
                  onChange={(outside) => onChange({ outside })}
                />
              </span>
              {o.outside !== "free" && <AimPreview layerId={layerId} objective={o} />}
              {o.outside === "fade" && (
                <>
                  <Slider label="Feather" link="fade:feather" help="Width of the fade, as a share of the canvas height. 0 is a hard edge." resetTo={0.1} value={o.feather} min={0} max={0.5} displayScale={100} digits={0} suffix="%" onChange={(feather, g) => onChange({ feather }, g)} />
                  <Slider label="Shift edge" link="fade:edge" help="Where the fade starts, measured from the target's outline. Positive keeps an opaque margin around the target; negative starts the fade inside it." resetTo={0} value={o.edge} min={-0.2} max={0.2} displayScale={100} digits={0} suffix="%" onChange={(edge, g) => onChange({ edge }, g)} />
                </>
              )}
            </>
          )}
          {o.kind === "image" && o.channels === "a" && !hasAlpha && <p className="hint">This layer has no transparency to train. Set its output to RGBA in the Network tab; that starts its network again.</p>}
          {o.kind === "image" && (
            <span title="How fine the match is. At 100% every training pixel counts. Lower values compare blurred versions of both pictures, so the target decides the layout and colours while the fine texture stays the layer's own.">
              <Slider label="Detail" resetTo={1} value={o.detail} min={0.02} max={1} log digits={2} onChange={(detail, g) => onChange({ detail }, g)} />
            </span>
          )}
          {o.kind === "image" && colours === 3 && (
            <>
              <Segmented
                label="Compare"
                value={o.metric}
                options={[
                  { value: "mse", label: "Colour" },
                  { value: "luma", label: "Brightness" },
                  { value: "ssim", label: "Structure" },
                ]}
                onChange={(metric) => onChange({ metric })}
              />
              {o.metric !== "ssim" && (
                <span title="Both pictures are first brought to the same average level and the same spread of light and dark, so a layer with the right shapes is not penalised for being darker or flatter than the target.">
                  <Toggle label="Match the pattern, not the overall level" checked={o.match_contrast} onChange={(match_contrast) => onChange({ match_contrast })} />
                </span>
              )}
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
              {o.spectrum === "slope" && <Slider label="Falloff β" resetTo={2} value={o.beta} min={0} max={4} onChange={(beta, g) => onChange({ beta }, g)} />}
            </>
          )}
          {o.kind === "style" && (
            <details className="fold">
              <summary>Which sizes of texture count</summary>
              <p className="hint">A look is compared at five sizes of detail, from the finest grain up to the biggest shapes. They all count the same unless you change them here; 0 leaves a size out. Most of the time there is no need to touch these.</p>
              {["Finest grain", "Fine texture", "Medium patterns", "Large shapes", "Largest shapes"].map((name, i) => (
                <Slider key={i} label={name} value={o.style_weights[i]} min={0} max={4} resetTo={1} onChange={(v, g) => onChange({ style_weights: o.style_weights.map((w, j) => (j === i ? v : w)) }, g)} />
              ))}
            </details>
          )}
          {fromFile && (o.kind === "image" || o.kind === "style" || o.spectrum === "image") && (
            <Segmented
              label="Placement"
              value={o.fit}
              options={[
                { value: "cover", label: "Fill" },
                { value: "contain", label: "Fit" },
                { value: "stretch", label: "Stretch" },
              ]}
              onChange={(fit) => onChange({ fit })}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function TrainTab({ layer }: { layer: CPPNLayer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const notify = useApp((s) => s.notify);
  const status = useApp((s) => (s.training && s.training.layer === layer.id ? s.training : null));
  const other = useApp((s) => (s.training && s.training.layer !== layer.id && s.training.status === "running" ? s.training.layer : null));
  const live = useApp((s) => (s.training?.layer === layer.id ? s.trainHistory : null));
  const leftOff = useApp((s) => s.trainStates[layer.id] ?? 0);
  // The chart of a layer that is not the one training (another layer is, or the project was just
  // opened) comes from the engine, which keeps every layer's history with its training state.
  const [kept, setKept] = useState<HistoryRow[]>(EMPTY);
  useEffect(() => {
    if (live || !leftOff) return setKept(EMPTY);
    let current = true;
    fetch(`/api/layers/${layer.id}/history`)
      .then((r) => r.json())
      .then((got: { history: HistoryRow[] }) => current && setKept(got.history))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [layer.id, leftOff, live === null]);
  const history = live ?? kept;
  const caps = useApp((s) => s.trainCaps);
  const spec: TrainSpec = layer.train ?? DEFAULT_TRAIN;
  const set = (props: Partial<TrainSpec>, gesture?: string) => sendCmd({ op: "set_train", id: layer.id, props }, gesture);
  const setObjective = (id: string, patch: Partial<Objective>, gesture?: string) => set({ objectives: spec.objectives.map((o) => (o.id === id ? { ...o, ...patch } : o)) }, gesture);
  const run = (action: "start" | "pause" | "resume" | "stop") => send({ type: "train", action, layer: layer.id });

  const add = async (kind: Objective["kind"]) => {
    if (kind === "spectral") return set({ objectives: [...spec.objectives, newObjective(kind, null)] });
    if (kind === "style" && !caps.style) notify("The style model (VGG19, 548 MB) will be downloaded the first time this objective runs.");
    const asset = await chooseImage();
    if (asset) set({ objectives: [...spec.objectives, newObjective(kind, asset.id)] });
  };

  const push = (objective: Objective) => set({ objectives: [...spec.objectives, objective] });
  const keepLook = () => {
    if (!caps.style) notify("The style model (VGG19, 548 MB) will be downloaded the first time this objective runs.");
    push({ ...newObjective("style", null, "original"), weight: 0.3 }); // 0.03 is a light touch, 3 barely lets the picture change
  };

  const others = useApp((s) => s.doc!.layers).filter((l) => l.id !== layer.id);
  const aimAtLayer = () => {
    // the layer above this one's neighbours first: the newest other layer
    const first = others[others.length - 1];
    push(first ? { ...newObjective("image", null, "layer"), layer: first.id } : newObjective("image", null, "original"));
  };
  const fadeOut = () => {
    if (layer.net.output !== "rgba") notify("A fade needs transparency. Set this layer's output to RGBA in the Network tab first; that starts its network again.");
    push({ ...newObjective("image", null, "vignette"), channels: "a" });
  };

  const state = status?.status ?? "idle";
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
        {other && <p className="hint">Another layer is training. Starting here stops that run.</p>}
        <LossChart history={history} objectives={spec.objectives} />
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
        {spec.objectives.length === 0 && <p className="hint">Choose what this layer should learn. Several objectives are added together by their weights.</p>}
        {spec.objectives.map((o, i) => (
          <ObjectiveCard
            key={o.id}
            objective={o}
            index={i}
            value={status?.losses.objectives[o.id]}
            layerId={layer.id}
            hasAlpha={layer.net.output === "rgba"}
            onChange={(patch, gesture) => setObjective(o.id, patch, gesture)}
            onRemove={() => set({ objectives: spec.objectives.filter((x) => x.id !== o.id) })}
          />
        ))}
        <div className="add-groups">
          <span className="add-label">Train toward</span>
          <div className="row add-row">
            <Button onClick={() => add("image")} title="Match an image file">An image</Button>
            <Button onClick={() => push(newObjective("image", null, "layers"))} title="Match the layers marked as target, as arranged on the canvas">
              The target layers
            </Button>
            <Button onClick={() => aimAtLayer()} title="Match one other layer as it looks now, whether or not it is showing. Use the R G B A switches to give it only some of this layer's outputs.">
              A layer
            </Button>
            <Button onClick={() => fadeOut()} title="Train this layer's transparency to fade out toward the edges of the canvas">
              A vignette
            </Button>
            <Button onClick={() => add("style")} title="Take on the texture of an image file">A style image</Button>
            <Button onClick={() => add("spectral")} title="Match how much fine and coarse detail there is">A spectrum</Button>
          </div>
          <span className="add-label">Keep the original</span>
          <div className="row add-row">
            <Button onClick={() => keepLook()} title="A style objective pointed at this layer's own picture from before training: keeps its texture while the layout changes">
              Its look
            </Button>
            <Button onClick={() => push({ ...newObjective("anchor", null), weight: 10 })} title="Penalise the weights for moving away from where they started">
              Its weights
            </Button>
          </div>
        </div>
      </Section>

      <Section title="Learning">
        <Slider label="Learning rate" resetTo={DEFAULT_TRAIN.lr} value={spec.lr} min={1e-6} max={1e-1} log digits={6} onChange={(lr, g) => set({ lr }, g)} />
        <Segmented
          label="Optimiser"
          value={spec.optimizer}
          options={[
            { value: "adam", label: "Adam" },
            { value: "sgd", label: "SGD" },
          ]}
          onChange={(optimizer) => set({ optimizer })}
        />
        <Slider label="Decay" resetTo={1} value={spec.lr_decay} min={0.1} max={1} onChange={(lr_decay, g) => set({ lr_decay }, g)} />
        <NumberField label="Decay every" resetTo={DEFAULT_TRAIN.decay_every} value={spec.decay_every} digits={0} suffix=" steps" onCommit={(v) => set({ decay_every: Math.max(1, Math.round(v)) })} />
        <Toggle label="Normalise gradients" checked={spec.grad_norm} onChange={(grad_norm) => set({ grad_norm })} />
        <Toggle label="Keep the colour layer fixed" checked={spec.trainable === "freeze_readout"} onChange={(on) => set({ trainable: on ? "freeze_readout" : "all" })} />
      </Section>

      <Section title="Sampling">
        <Segmented label="Resolution" resetTo={DEFAULT_TRAIN.resolution} value={spec.resolution} options={[64, 128, 256, 384, 512].map((v) => ({ value: v, label: String(v) }))} onChange={(resolution) => set({ resolution })} />
        <Slider label="Latent noise" resetTo={0} value={spec.z_noise} min={0} max={1} onChange={(z_noise, g) => set({ z_noise }, g)} />
        <Slider label="Position noise" resetTo={0} value={spec.coord_noise} min={0} max={2} suffix=" px" onChange={(coord_noise, g) => set({ coord_noise }, g)} />
        <Setting spec={TRAIN.mask_aware} value={spec.mask_aware} onChange={(mask_aware) => set({ mask_aware })} />
        <NumberField label="Stop after" resetTo={0} value={spec.max_steps} digits={0} suffix=" steps" onCommit={(v) => set({ max_steps: Math.max(0, Math.round(v)) })} />
        <NumberField label="Repaint every" resetTo={DEFAULT_TRAIN.preview_every} value={spec.preview_every} digits={0} suffix=" steps" onCommit={(v) => set({ preview_every: Math.max(1, Math.round(v)) })} />
        <p className="hint">"Stop after 0" trains until you stop it. A higher resolution learns finer detail and takes longer per step.</p>
      </Section>
    </>
  );
}

const EMPTY: HistoryRow[] = [];
