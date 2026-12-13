// Training a CPPN layer: what to aim for, how fast to learn, and a live view of the losses.
// Settings are ordinary document edits; the engine re-reads them every few milliseconds, so
// everything here can be changed while a run is going.
import { useEffect, useRef } from "react";
import { chooseImage, send } from "../net/socket";
import { DEFAULT_TRAIN, newObjective, type CPPNLayer, type HistoryRow, type Objective, type TrainSpec } from "../protocol";
import { useApp } from "../state/store";
import { Button, IconButton, NumberField, Section, Segmented, Slider, Toggle } from "./controls";
import { TrashIcon } from "./icons";

const KIND_LABEL: Record<Objective["kind"], string> = { image: "Match an image", style: "Match a style", spectral: "Match a spectrum", text: "Match a description" };
const SERIES = 6;

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function fmt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "–";
  return Math.abs(value) >= 100 || Math.abs(value) < 0.001 ? value.toExponential(2) : value.toPrecision(3);
}

/** Loss against step on a log scale: the total, and each objective's own (unweighted) loss. */
function LossChart({ history, objectives }: { history: HistoryRow[]; objectives: Objective[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useApp((s) => s.theme);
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
    const pad = { l: 40, r: 6, t: 6, b: 16 };
    const ink = cssVar("--c-ink-faint");
    g.font = `${cssVar("--fs-small")} ${cssVar("--font-ui")}`;
    g.fillStyle = ink;
    g.strokeStyle = cssVar("--c-line-soft");
    g.lineWidth = 1;
    if (history.length < 2) {
      g.textAlign = "center";
      g.fillText("The losses will be drawn here as training runs.", w / 2, h / 2);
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
    let l0 = Math.floor(Math.log10(lo));
    let l1 = Math.ceil(Math.log10(hi));
    if (l1 === l0) l1 += 1;
    const x0 = history[0][0];
    const x1 = history[history.length - 1][0];
    const X = (step: number) => pad.l + ((step - x0) / Math.max(1, x1 - x0)) * (w - pad.l - pad.r);
    const Y = (v: number) => pad.t + (1 - (Math.log10(v) - l0) / (l1 - l0)) * (h - pad.t - pad.b);
    g.textAlign = "right";
    g.textBaseline = "middle";
    for (let e = l0; e <= l1; e++) {
      const y = Math.round(Y(10 ** e)) + 0.5;
      g.beginPath();
      g.moveTo(pad.l, y);
      g.lineTo(w - pad.r, y);
      g.stroke();
      g.fillText(`1e${e}`, pad.l - 4, y);
    }
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.fillText(String(x0), pad.l, h - 3);
    g.textAlign = "right";
    g.fillText(`step ${x1}`, w - pad.r, h - 3);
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
  }, [history, objectives, theme]);
  return <canvas ref={ref} className="loss-chart" />;
}

function ObjectiveCard({ objective: o, index, value, onChange, onRemove }: { objective: Objective; index: number; value: number | undefined; onChange: (patch: Partial<Objective>, gesture?: string) => void; onRemove: () => void }) {
  const replace = async () => {
    const asset = await chooseImage();
    if (asset) onChange({ asset: asset.id });
  };
  return (
    <div className="objective" data-off={!o.enabled || undefined}>
      <header className="objective-head">
        {o.asset && (
          <button type="button" className="target-thumb" onClick={replace} title="Choose a different image">
            <img src={`/api/assets/${o.asset}/thumb?size=128`} alt="Target" />
          </button>
        )}
        <span className="series-dot" style={{ background: `var(--c-series-${(index % SERIES) + 1})` }} />
        <span className="objective-title">{KIND_LABEL[o.kind]}</span>
        <span className="objective-value">{fmt(value)}</span>
        <Toggle label="On" checked={o.enabled} onChange={(enabled) => onChange({ enabled })} />
        <IconButton title="Remove this objective" onClick={onRemove}>
          <TrashIcon />
        </IconButton>
      </header>
      <div className="objective-body">
        <div className="objective-fields">
          <Slider label="Weight" value={o.weight} min={0.001} max={1000} log digits={3} onChange={(weight, g) => onChange({ weight }, g)} />
          {o.kind === "image" && (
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
              {o.metric !== "ssim" && <Toggle label="Ignore contrast and brightness" checked={o.match_contrast} onChange={(match_contrast) => onChange({ match_contrast })} />}
            </>
          )}
          {o.kind === "spectral" && (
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
              {o.spectrum === "slope" && <Slider label="Falloff β" value={o.beta} min={0} max={4} onChange={(beta, g) => onChange({ beta }, g)} />}
            </>
          )}
          {o.kind === "style" &&
            ["Fine", "", "Mid", "", "Coarse"].map((name, i) => (
              <Slider
                key={i}
                label={name || " "}
                value={o.style_weights[i]}
                min={0}
                max={4}
                onChange={(v, g) => onChange({ style_weights: o.style_weights.map((w, j) => (j === i ? v : w)) }, g)}
              />
            ))}
          {o.asset && (o.kind === "image" || o.kind === "style" || o.spectrum === "image") && (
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
  const history = useApp((s) => (s.training?.layer === layer.id ? s.trainHistory : EMPTY));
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
            <Button kind="primary" disabled={!ready} onClick={() => run("start")} title={ready ? "Train this layer toward its objectives" : "Add an objective first"}>
              Start training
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
            onChange={(patch, gesture) => setObjective(o.id, patch, gesture)}
            onRemove={() => set({ objectives: spec.objectives.filter((x) => x.id !== o.id) })}
          />
        ))}
        <div className="row add-row">
          <Button onClick={() => add("image")}>Add a target image</Button>
          <Button onClick={() => add("style")}>Add a style image</Button>
          <Button onClick={() => add("spectral")}>Add a spectrum</Button>
        </div>
      </Section>

      <Section title="Learning">
        <Slider label="Learning rate" value={spec.lr} min={1e-6} max={1e-1} log digits={6} onChange={(lr, g) => set({ lr }, g)} />
        <Segmented
          label="Optimiser"
          value={spec.optimizer}
          options={[
            { value: "adam", label: "Adam" },
            { value: "sgd", label: "SGD" },
          ]}
          onChange={(optimizer) => set({ optimizer })}
        />
        <Slider label="Decay" value={spec.lr_decay} min={0.1} max={1} onChange={(lr_decay, g) => set({ lr_decay }, g)} />
        <NumberField label="Decay every" value={spec.decay_every} digits={0} suffix=" steps" onCommit={(v) => set({ decay_every: Math.max(1, Math.round(v)) })} />
        <Toggle label="Normalise gradients" checked={spec.grad_norm} onChange={(grad_norm) => set({ grad_norm })} />
        <Toggle label="Keep the colour layer fixed" checked={spec.trainable === "freeze_readout"} onChange={(on) => set({ trainable: on ? "freeze_readout" : "all" })} />
      </Section>

      <Section title="Sampling">
        <Segmented label="Resolution" value={spec.resolution} options={[64, 128, 256, 384, 512].map((v) => ({ value: v, label: String(v) }))} onChange={(resolution) => set({ resolution })} />
        <Slider label="Latent noise" value={spec.z_noise} min={0} max={1} onChange={(z_noise, g) => set({ z_noise }, g)} />
        <Slider label="Position noise" value={spec.coord_noise} min={0} max={2} suffix=" px" onChange={(coord_noise, g) => set({ coord_noise }, g)} />
        <Toggle label="Only count pixels the mask shows" checked={spec.mask_aware} onChange={(mask_aware) => set({ mask_aware })} />
        <NumberField label="Stop after" value={spec.max_steps} digits={0} suffix=" steps" onCommit={(v) => set({ max_steps: Math.max(0, Math.round(v)) })} />
        <NumberField label="Repaint every" value={spec.preview_every} digits={0} suffix=" steps" onCommit={(v) => set({ preview_every: Math.max(1, Math.round(v)) })} />
        <p className="hint">"Stop after 0" trains until you stop it. A higher resolution learns finer detail and takes longer per step.</p>
      </Section>
    </>
  );
}

const EMPTY: HistoryRow[] = [];
