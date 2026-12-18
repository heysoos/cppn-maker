// The Network tab's "Starting weights": how a tanh network's weights are drawn from its seed (a tile
// per way, each showing the picture that draw gives this layer, and a small chart of its spread of
// values), the weight and bias scales on one pad beside a larger picture of the chosen draw, and the
// button that opens the weights drawer under the canvas. While the pad is dragged the pictures
// follow it; the network itself changes when the drag ends.
import { useEffect, useRef, useState } from "react";
import type { CPPNLayer, InitScheme, NetworkSpec } from "../protocol";
import { DEFAULT_NET } from "../protocol";
import { helpAttrs } from "../kit/help";
import { Block } from "../kit/Card";
import { Setting } from "../kit/Setting";
import { onFrame, onMessage, send } from "../net/socket";
import { Paced, PictureTargets } from "../render/livePictures";
import { drawOwnLook, lookKey, rawPicture, type RawPicture } from "../render/ownLook";
import { NETWORK } from "../settings/network";
import { useApp } from "../state/store";
import { Button } from "./controls";
import { DiceIcon, WeightsIcon } from "./icons";

type InitProps = Partial<Pick<NetworkSpec, "init" | "init_weight" | "init_bias" | "init_nu" | "init_k">>;

/** A small histogram of each way's spread of weights. */
const GLYPH_BARS: Record<InitScheme, number[]> = {
  classic: [0.1, 0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 0.1], // the first layer's flat spread
  normal: [0.05, 0.15, 0.45, 0.9, 0.9, 0.45, 0.15, 0.05],
  orthogonal: [0.1, 0.3, 0.6, 0.8, 0.8, 0.6, 0.3, 0.1],
  student_t: [0.25, 0.12, 0.25, 1, 1, 0.25, 0.12, 0.25],
  sparse: [0.08, 0.1, 0.12, 1, 1, 0.12, 0.1, 0.08],
  xavier: [0.05, 0.12, 0.4, 0.85, 0.85, 0.4, 0.12, 0.05],
  kaiming: [0.04, 0.15, 0.42, 0.8, 0.8, 0.42, 0.15, 0.04],
};

/** Draws with their own fixed spreads: the pad does not apply to them. */
const FIXED: InitScheme[] = ["classic", "xavier", "kaiming"];

export function InitGlyph({ scheme }: { scheme: InitScheme }) {
  const bars = GLYPH_BARS[scheme];
  return (
    <svg className="init-glyph" viewBox="0 0 48 22" aria-hidden>
      <line x1="2" y1="20.500" x2="46" y2="20.500" />
      {bars.map((h, i) => (
        <rect key={i} x={4 + i * 5.2} y={20 - h * 17} width="4" height={h * 17} rx="0.6" />
      ))}
      {scheme === "orthogonal" && <path d="M38 3l7 0M41.500 0v6" />}
    </svg>
  );
}

const PREVIEW_PX = 112; // the long side of each preview, drawn by the engine
const SETTLE_MS = 60; // the tiles are asked for again shortly after a change
const STUCK_MS = 1500; // a drag picture that never comes back stops holding up the next
let initReq = 4_000_000;

/** What a draw would look like on this layer: each way's picture at the set scales, and while the pad
 *  is dragged, the chosen way's picture at the dragged scales, as fast as the engine draws it. */
function useInitPictures(layer: CPPNLayer, scheme: InitScheme, props: InitProps, drag: InitProps | null): (name: string) => (el: HTMLCanvasElement | null) => void {
  const targets = useRef(new PictureTargets<HTMLCanvasElement>((el) => el.isConnected));
  const raws = useRef(new Map<string, RawPicture>());
  const latest = useRef({ req: 0, order: [] as string[] });
  const current = useRef(layer);
  current.current = layer;
  const canvas = useApp((s) => s.doc!.canvas);
  const look = lookKey(layer);
  const itemsFor = (p: InitProps, only?: InitScheme) =>
    NETWORK.init.options.filter((o) => !only || o.value === only).map(({ value }) => ({ name: value, net: FIXED.includes(value) ? { init: value } : { ...p, init: value } }));
  const payload = JSON.stringify(itemsFor(props));
  const dragPayload = drag ? JSON.stringify(itemsFor(drag, scheme)) : null;
  const own = JSON.stringify([layer.net, layer.z, canvas.width_px, canvas.height_px]);
  const draw = (name: string) => targets.current.targets(name).forEach((el) => drawOwnLook(el, raws.current.get(name), current.current));
  const ask = (items: string) => {
    latest.current = { req: ++initReq, order: [] };
    send({ type: "variations", layer: current.current.id, mode: "init", size: PREVIEW_PX, req: latest.current.req, items: JSON.parse(items) });
    return latest.current.req;
  };
  const stuck = useRef<ReturnType<typeof setTimeout>>();
  const dragReq = useRef(0);
  const paced = useRef<Paced<string>>();
  const pacer = () =>
    new Paced<string>((items) => {
      dragReq.current = ask(items);
      clearTimeout(stuck.current);
      stuck.current = setTimeout(() => paced.current?.done(), STUCK_MS);
    });

  // only the newest request's pictures are drawn: an older one finishing late never paints over it
  useEffect(() => {
    const offMessage = onMessage((message) => {
      if (message.type === "variations" && message.req === latest.current.req) latest.current.order = message.names ?? [];
    });
    const offFrame = onFrame("variation", (frame) => {
      if (frame.header.req !== latest.current.req) return;
      const name = latest.current.order[frame.header.index ?? -1];
      if (name === undefined) return;
      raws.current.set(name, rawPicture(frame));
      draw(name);
      if (frame.header.req === dragReq.current) {
        clearTimeout(stuck.current);
        paced.current?.done();
      }
    });
    return () => {
      offMessage();
      offFrame();
      clearTimeout(stuck.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // every tile, at the scales that are set
  useEffect(() => {
    const timer = setTimeout(() => ask(payload), SETTLE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer.id, own, payload]);

  // the chosen way, following the pad
  useEffect(() => {
    if (dragPayload === null) {
      paced.current = undefined;
      return;
    }
    paced.current ??= pacer();
    paced.current.ask(dragPayload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragPayload]);

  // the layer's effects changed: the pictures follow, as the canvas does
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => raws.current.forEach((_, name) => draw(name)), [look]);

  return (name) => (el) => {
    if (!el) return;
    targets.current.attach(el, name);
    if (raws.current.has(name)) drawOwnLook(el, raws.current.get(name), current.current);
  };
}

const W_MIN = 0.25;
const W_MAX = 16;
const B_MAX = 2;
const toX = (w: number) => Math.log(w / W_MIN) / Math.log(W_MAX / W_MIN);
const fromX = (x: number) => W_MIN * (W_MAX / W_MIN) ** Math.min(1, Math.max(0, x));

/** σw across (log), σb up: one dot, dragged; the change is sent when the drag ends. */
function ScalePad({ weight, bias, disabled, onCommit, onDrag }: { weight: number; bias: number; disabled: boolean; onCommit: (w: number, b: number) => void; onDrag: (at: [number, number] | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDragState] = useState<[number, number] | null>(null);
  const setDrag = (at: [number, number] | null) => {
    setDragState(at);
    onDrag(at);
  };
  const [w, b] = drag ?? [weight, bias];
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = box.current!.getBoundingClientRect();
    const fine = (v: number, d: number) => +v.toFixed(d);
    return [fine(fromX((e.clientX - r.left) / r.width), 2), fine(B_MAX * Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)), 2)];
  };
  return (
    <div className="scale-pad" data-disabled={disabled || undefined} {...helpAttrs("Weight and bias scales", disabled ? "This draw has its own fixed spreads. Pick Normal, Orthogonal, Student‑t or Sparse to set these." : "Across: σw, each weight's spread. Up: σb, the biases' spread.", disabled ? undefined : "Drag · right-click resets both · ⟲ starts the network again")}>
      <span className="scale-pad-y">Bias scale σb</span>
      <div className="scale-pad-plot">
        <span className="scale-pad-tick scale-pad-tick-top">{B_MAX}</span>
        <span className="scale-pad-tick scale-pad-tick-bottom">0</span>
        <div
          ref={box}
          className="scale-pad-area"
          onPointerDown={(e) => {
            if (disabled || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag(at(e));
          }}
          onPointerMove={(e) => drag && setDrag(at(e))}
          onPointerUp={() => {
            if (!drag) return;
            setDrag(null);
            if (drag[0] !== weight || drag[1] !== bias) onCommit(drag[0], drag[1]);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            if (!disabled) onCommit(DEFAULT_NET.init_weight, DEFAULT_NET.init_bias);
          }}
        >
          <div className="scale-pad-dot" style={{ left: `${toX(w) * 100}%`, top: `${(1 - b / B_MAX) * 100}%` }} />
          <span className="scale-pad-value">
            σw {w.toFixed(2)} · σb {b.toFixed(2)}
          </span>
        </div>
        <div className="scale-pad-x">
          <span>{W_MIN}</span>
          <span>Weight scale σw</span>
          <span>{W_MAX}</span>
        </div>
      </div>
    </div>
  );
}

export function StartingWeights({ layer, restart, reseed }: { layer: CPPNLayer; restart: (props: InitProps) => void; reseed: () => void }) {
  const net = layer.net;
  const open = useApp((s) => s.weightsOpen);
  const setOpen = useApp((s) => s.setWeightsOpen);
  const tanh = net.activation === "tanh";
  const scheme = net.init ?? "classic";
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const others = { init_nu: net.init_nu ?? DEFAULT_NET.init_nu, init_k: net.init_k ?? DEFAULT_NET.init_k };
  const set = { init_weight: net.init_weight ?? DEFAULT_NET.init_weight, init_bias: net.init_bias ?? DEFAULT_NET.init_bias, ...others };
  const picture = useInitPictures(layer, scheme, set, drag && { init_weight: drag[0], init_bias: drag[1], ...others });
  return (
    <div className="starting-weights">
      {tanh ? (
        <>
          <Block label={NETWORK.init.label} help={NETWORK.init.help}>
          <div
            className="init-tiles"
            role="radiogroup"
            aria-label={NETWORK.init.label}
            onContextMenu={(e) => {
              e.preventDefault();
              if (scheme !== "classic") restart({ init: "classic" });
            }}
          >
            {NETWORK.init.options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={scheme === o.value}
                className="init-tile"
                data-on={scheme === o.value || undefined}
                onClick={() => scheme !== o.value && restart({ init: o.value })}
                {...helpAttrs(o.label, o.help, "Click to draw this way · right-click goes back to Classic")}
              >
                <canvas ref={picture(o.value)} />
                <InitGlyph scheme={o.value} />
                <span>{o.label}</span>
              </button>
            ))}
          </div>
          </Block>
          <div className="init-pad-row">
            <ScalePad weight={net.init_weight ?? DEFAULT_NET.init_weight} bias={net.init_bias ?? DEFAULT_NET.init_bias} disabled={FIXED.includes(scheme)} onDrag={setDrag} onCommit={(init_weight, init_bias) => restart({ init_weight, init_bias })} />
            <div className="init-preview" {...helpAttrs("Preview", "This layer drawn the chosen way at these scales, before any training. It follows the pad as you drag.")}>
              <canvas ref={picture(scheme)} />
            </div>
          </div>
          {scheme === "student_t" && <Setting spec={NETWORK.init_nu} value={net.init_nu ?? DEFAULT_NET.init_nu} onChange={(init_nu) => restart({ init_nu })} />}
          {scheme === "sparse" && <Setting spec={NETWORK.init_k} value={net.init_k ?? DEFAULT_NET.init_k} onChange={(init_k) => restart({ init_k: Math.max(1, Math.round(init_k)) })} />}
        </>
      ) : (
        <p className="weights-note">{net.activation === "sine" ? "Sine (SIREN)" : "Filters (MFN)"} networks draw their own starting weights, matched to their waves.</p>
      )}
      <div className="row">
        <Button onClick={reseed} help="A new seed: new starting weights drawn the same way.">
          <DiceIcon /> New seed
        </Button>
        <Button kind={open ? "primary" : "plain"} onClick={() => setOpen(!open)} help="Opens the weights under the canvas: see every neuron's inputs and drag them by hand.">
          <WeightsIcon /> {open ? "Hide weights" : "Show weights"}
        </Button>
      </div>
    </div>
  );
}
