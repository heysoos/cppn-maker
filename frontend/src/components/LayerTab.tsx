// Properties every layer has: where it sits, how its colours are adjusted, and its mask.
import { applyMask } from "../actions";
import { useEffect, useMemo, useRef, useState } from "react";
import { chooseImage, onFrame, send } from "../net/socket";
import type {
  ColorAdjust,
  Command,
  CurveChannel,
  CurvePoint,
  Layer,
  Levels,
  Transform,
} from "../protocol";
import { drawOwnLook, lookKey, rawPicture, type RawPicture } from "../render/ownLook";
import { canvasRect } from "../render/scheduler";
import { thumbAsk } from "../render/thumbs";
import { LAYER, type Channel } from "../settings/layer";
import { newGestureId, useApp } from "../state/store";
import { adjustActive, histogram } from "../gl/curves";
import { helpAttrs, Setting } from "../kit";
import { Button, Section, Select } from "./controls";
import { CurveEditor, LevelsRow } from "./CurveEditor";
import { maskSource, maskSources } from "../layers/maskSources";

type LayerProps = Extract<Command, { op: "set_layer" }>["props"];
type MaskProps = Extract<Command, { op: "set_mask_props" }>["props"];

const SUFFIX: Record<Channel, string> = {
  all: "",
  r: " · R",
  g: " · G",
  b: " · B",
  a: " · A",
};

export function LayerTab({ layer }: { layer: Layer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const set = (props: LayerProps, gesture?: string) =>
    sendCmd({ op: "set_layer", id: layer.id, props }, gesture);
  const [channel, setChannel] = useState<Channel>("all");
  // the layer's own picture, from Before and after: its histogram goes behind the curve
  const [pixels, setPixels] = useState<ImageData | null>(null);
  useEffect(() => setPixels(null), [layer.id]);
  const hist = useMemo(() => (pixels ? histogram(pixels.data, channel) : undefined), [pixels, channel]);
  const t = layer.transform;
  const a = layer.adjust;
  const moved = t.tx !== 0 || t.ty !== 0 || t.rotation !== 0 || t.scale !== 1;

  const importMask = async () => {
    const asset = await chooseImage();
    if (asset)
      sendCmd({
        op: "set_mask",
        id: layer.id,
        mask: { asset: asset.id, channel: asset.hasAlpha ? "alpha" : "luma" },
      });
  };
  const layers = useApp((s) => s.doc?.layers ?? []);
  const mask = layer.mask;
  const fromLayer = !!mask?.layer;
  const source = maskSource(layer);
  const pickSource = (value: string) => {
    if (value === "") sendCmd({ op: "set_mask", id: layer.id, mask: null });
    else if (value === "image") void importMask();
    else sendCmd({ op: "set_mask", id: layer.id, mask: { layer: value, channel: mask?.channel ?? "luma", invert: mask?.invert ?? false } });
  };
  const sources = maskSources(layer, layers);
  const setMask = (props: MaskProps, gesture?: string) =>
    sendCmd({ op: "set_mask_props", id: layer.id, props }, gesture);

  // the whole curves object goes with every change: the engine replaces it as one value.
  // The All curve's exposure and contrast are the layer's own.
  const setCurve = (
    ch: CurveChannel,
    patch: {
      exposure?: number;
      contrast?: number;
      points?: CurvePoint[] | null;
      levels?: Levels | null;
    },
    gesture?: string,
  ) => {
    if (ch === "all" && patch.points === undefined && patch.levels === undefined)
      return set({ adjust: patch as Partial<ColorAdjust> }, gesture);
    const next = { ...a.curves };
    const own: Record<string, unknown> = { ...next[ch], ...patch };
    for (const k of ["points", "levels", "exposure", "contrast"])
      if (!own[k]) delete own[k];
    if (Object.keys(own).length) next[ch] = own;
    else delete next[ch];
    set({ adjust: { curves: next } }, gesture);
  };
  const exposure =
    channel === "all" ? a.exposure : (a.curves[channel]?.exposure ?? 0);
  const contrast =
    channel === "all" ? a.contrast : (a.curves[channel]?.contrast ?? 0);

  return (
    <>
      <div className="layer-name-field-wrap" {...helpAttrs("Name", "The layer's name. Press Enter to keep it.")}>
        <input
          key={`${layer.id}:${layer.name}`}
          className="text layer-name-field"
          aria-label="Layer name"
          defaultValue={layer.name}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              (e.target as HTMLInputElement).value = layer.name;
              (e.target as HTMLInputElement).blur();
            }
            e.stopPropagation();
          }}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name && name !== layer.name) set({ name });
            else e.target.value = layer.name;
          }}
        />
      </div>

      <Section
        title="Position"
        actions={
          moved && (
            <Button
              onClick={() =>
                set({ transform: { tx: 0, ty: 0, rotation: 0, scale: 1 } })
              }
              title="Put the layer back where it started"
            >
              Reset
            </Button>
          )
        }
      >
        <TransformGrid
          transform={t}
          onChange={(transform, g) => set({ transform }, g)}
        />
      </Section>

      <Section
        title="Colour"
        actions={
          adjustActive(a) && (
            <Button
              onClick={() =>
                set({
                  adjust: {
                    exposure: 0,
                    contrast: 0,
                    saturation: 0,
                    hue: 0,
                    invert: false,
                    curves: {},
                  },
                })
              }
              title="Clear all colour adjustments, curves included"
            >
              Reset
            </Button>
          )
        }
      >
        <BeforeAfter layer={layer} onPixels={setPixels} />
        <Setting spec={LAYER.channel} value={channel} onChange={setChannel} />
        <CurveEditor
          adjust={a}
          channel={channel}
          onPoints={(points, g) => setCurve(channel, { points }, g)}
          onTone={(patch, g) => setCurve(channel, patch, g)}
          histogram={hist}
        />
        <LevelsRow levels={a.curves[channel]?.levels} onChange={(levels, g) => setCurve(channel, { levels }, g)} />
        <div className="kit-stack">
          <Setting
            spec={LAYER.exposure}
            label={LAYER.exposure.label + SUFFIX[channel]}
            link="col:e"
            value={exposure}
            onChange={(v, g) => setCurve(channel, { exposure: v }, g)}
          />
          <Setting
            spec={LAYER.contrast}
            label={LAYER.contrast.label + SUFFIX[channel]}
            link="col:c"
            value={contrast}
            onChange={(v, g) => setCurve(channel, { contrast: v }, g)}
          />
        </div>
        <div className="kit-wheelrow">
          <HueWheel
            hue={a.hue}
            saturation={a.saturation}
            onChange={(p, g) => set({ adjust: p }, g)}
          />
          <div className="kit-stack">
            <Setting
              spec={LAYER.hue}
              link="col:h"
              value={a.hue}
              onChange={(hue, g) => set({ adjust: { hue } }, g)}
            />
            <Setting
              spec={LAYER.saturation}
              link="col:s"
              value={a.saturation}
              onChange={(saturation, g) => set({ adjust: { saturation } }, g)}
            />
            <Setting
              spec={LAYER.invert}
              value={a.invert}
              onChange={(invert) => set({ adjust: { invert } })}
            />
          </div>
        </div>
      </Section>

      <Section
        title="Mask"
        help="Chooses where this layer shows: an image, another layer as it looks (live), or this layer's own picture."
      >
        <div {...helpAttrs("Source", "None, an image, or a layer's picture kept live: a CPPN layer's mask follows its network.")}>
          <Select label="Source" value={source} options={sources} onChange={pickSource} />
        </div>
        {mask ? (
          <>
            <Setting
              spec={LAYER.mask_channel}
              value={mask.channel}
              onChange={(channel) => setMask({ channel })}
            />
            <Setting
              spec={LAYER.mask_invert}
              value={mask.invert}
              onChange={(invert) => setMask({ invert })}
            />
            {!fromLayer && (
              <>
                <Setting
                  spec={LAYER.mask_linked}
                  value={mask.linked}
                  onChange={(linked) => setMask({ linked })}
                />
                <TransformGrid
                  transform={mask.transform}
                  onChange={(transform, g) => setMask({ transform }, g)}
                />
                <Button onClick={importMask}>Replace image</Button>
              </>
            )}
            <Button
              onClick={() => applyMask(layer.id)}
              help="Bakes the mask into the layer's pixels and removes it. It looks the same; a CPPN layer becomes an image you can paint."
            >
              Apply mask
            </Button>
          </>
        ) : null}
      </Section>
    </>
  );
}

function TransformGrid({
  transform: t,
  onChange,
}: {
  transform: Transform;
  onChange: (patch: Partial<Transform>, gesture?: string) => void;
}) {
  return (
    <div className="kit-grid-2">
      <Setting
        spec={LAYER.tx}
        value={t.tx}
        onChange={(tx, g) => onChange({ tx }, g)}
      />
      <Setting
        spec={LAYER.ty}
        value={t.ty}
        onChange={(ty, g) => onChange({ ty }, g)}
      />
      <Setting
        spec={LAYER.rotation}
        value={t.rotation}
        onChange={(rotation, g) => onChange({ rotation }, g)}
      />
      <Setting
        spec={LAYER.scale}
        value={t.scale}
        onChange={(scale, g) => onChange({ scale }, g)}
      />
    </div>
  );
}

// ------------------------------------------------------------------ before and after

const PIC = 160;

/** The layer's own picture before the colour settings and after them (and its effects, as the
 *  canvas shows it), side by side. */
function BeforeAfter({ layer, onPixels }: { layer: Layer; onPixels: (pixels: ImageData) => void }) {
  const before = useRef<HTMLCanvasElement>(null);
  const after = useRef<HTMLCanvasElement>(null);
  const raw = useRef<RawPicture | null>(null);
  const [got, setGot] = useState(0);
  const catalogue = useApp((s) => s.effectCatalogue);
  const key = useApp((s) => s.renderKeys[layer.id]);
  const busy = useApp((s) => s.gestures > 0);
  const doc = useApp((s) => s.doc);
  const aspect = doc ? doc.canvas.width_px / doc.canvas.height_px : 1;
  const width = aspect >= 1 ? PIC : Math.max(8, Math.round(PIC * aspect));
  const height = aspect >= 1 ? Math.max(8, Math.round(PIC / aspect)) : PIC;

  useEffect(() => {
    if (!doc || busy) return;
    const ask = thumbAsk(layer.id, "before-after");
    const off = onFrame("thumb", (frame) => {
      if (!ask.takes(frame.header)) return;
      raw.current = rawPicture(frame);
      onPixels(new ImageData(raw.current.pixels, raw.current.width, raw.current.height));
      setGot((n) => n + 1);
    });
    const timer = window.setTimeout(
      () =>
        send({
          type: "render",
          layer: layer.id,
          kind: "thumb",
          region: { ...canvasRect(doc), width, height },
          req: ask.req,
          slot: ask.slot,
        }),
      350,
    );
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [layer.id, key, busy, width, height]); // eslint-disable-line react-hooks/exhaustive-deps

  // colour and effect edits are drawn here, without asking the engine
  const look = lookKey(layer, Infinity, !!raw.current?.toLocal);
  useEffect(() => {
    const src = raw.current;
    if (!src || !before.current || !after.current) return;
    before.current.getContext("2d")!.putImageData(new ImageData(src.pixels, src.width, src.height), 0, 0);
    drawOwnLook(after.current, src, layer);
  }, [got, look, catalogue]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className="kit-ba"
      {...helpAttrs(
        "Before and after",
        "This layer's own picture before the colour settings below, and after them, with its effects, as the canvas shows it.",
      )}
    >
      {(["before", "after"] as const).map((k) => (
        <div key={k}>
          <canvas
            ref={k === "before" ? before : after}
            width={width}
            height={height}
          />
          <span>{k}</span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ hue and saturation wheel

const HELP_WHEEL =
  "Around the wheel is hue: where red ends up. Out from the centre is saturation: the centre is grey (−100), the dashed ring is unchanged (0), the edge is more vivid (+100). Same as the two sliders. Right-click resets both.";

function HueWheel({
  hue,
  saturation,
  onChange,
}: {
  hue: number;
  saturation: number;
  onChange: (
    p: { hue?: number; saturation?: number },
    gesture?: string,
  ) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const gesture = useRef("");
  const [local, setLocal] = useState<{
    hue: number;
    saturation: number;
  } | null>(null);
  const h = local?.hue ?? hue;
  const s = local?.saturation ?? saturation;
  const at = (ev: React.PointerEvent) => {
    const r = el.current!.getBoundingClientRect();
    const dx = ev.clientX - r.left - r.width / 2;
    const dy = ev.clientY - r.top - r.height / 2;
    const v = {
      hue: Math.round((Math.atan2(dy, dx) * 180) / Math.PI),
      saturation:
        Math.round(
          Math.min(
            1,
            Math.max(-1, (Math.hypot(dx, dy) / (r.width / 2)) * 2 - 1),
          ) * 100,
        ) / 100,
    };
    setLocal(v);
    onChange(v, gesture.current);
  };
  const angle = (h * Math.PI) / 180;
  const radius = ((s + 1) / 2) * 50;
  return (
    <div
      ref={el}
      className="kit-wheel"
      data-link="col:h"
      data-link-also="col:s"
      {...helpAttrs("Hue and saturation", HELP_WHEEL)}
      onPointerDown={(ev) => {
        if (ev.button !== 0) return;
        gesture.current = newGestureId();
        el.current!.setPointerCapture(ev.pointerId);
        at(ev);
      }}
      onPointerMove={(ev) =>
        el.current!.hasPointerCapture(ev.pointerId) && at(ev)
      }
      onPointerUp={() => setLocal(null)}
      onPointerCancel={() => setLocal(null)}
      onContextMenu={(ev) => {
        ev.preventDefault();
        onChange({ hue: 0, saturation: 0 }, newGestureId());
      }}
    >
      <span className="kit-wheel-ring" />
      <span
        className="kit-wheel-mark"
        style={{
          left: `${50 + Math.cos(angle) * radius}%`,
          top: `${50 + Math.sin(angle) * radius}%`,
        }}
      />
    </div>
  );
}
