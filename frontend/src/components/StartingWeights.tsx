// The Network tab's "Starting weights": how a tanh network's weights are drawn from its seed (a tile
// per way, each with a picture of its spread of values), the weight and bias scales on one pad,
// and the button that opens the weights drawer under the canvas.
import { useRef, useState } from "react";
import type { CPPNLayer, InitScheme, NetworkSpec } from "../protocol";
import { DEFAULT_NET } from "../protocol";
import { helpAttrs } from "../kit/help";
import { Setting } from "../kit/Setting";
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
};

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

const W_MIN = 0.25;
const W_MAX = 16;
const B_MAX = 2;
const toX = (w: number) => Math.log(w / W_MIN) / Math.log(W_MAX / W_MIN);
const fromX = (x: number) => W_MIN * (W_MAX / W_MIN) ** Math.min(1, Math.max(0, x));

/** σw across (log), σb up: one dot, dragged; the change is sent when the drag ends. */
function ScalePad({ weight, bias, disabled, onCommit }: { weight: number; bias: number; disabled: boolean; onCommit: (w: number, b: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const [w, b] = drag ?? [weight, bias];
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = box.current!.getBoundingClientRect();
    const fine = (v: number, d: number) => +v.toFixed(d);
    return [fine(fromX((e.clientX - r.left) / r.width), 2), fine(B_MAX * Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)), 2)];
  };
  return (
    <div className="scale-pad" data-disabled={disabled || undefined} {...helpAttrs("Weight and bias scales", disabled ? "Classic has its own spreads. Pick another way above to set these." : "Across: σw, each weight's spread. Up: σb, the biases' spread.", disabled ? undefined : "Drag · right-click resets both · ⟲ starts the network again")}>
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
          <div className="scale-pad-cross" style={{ left: `${toX(w) * 100}%`, top: `${(1 - b / B_MAX) * 100}%` }} />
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
  return (
    <div className="starting-weights">
      {tanh ? (
        <>
          <Setting spec={NETWORK.init} value={scheme} columns={5} options={NETWORK.init.options.map((o) => ({ ...o, icon: <InitGlyph scheme={o.value} /> }))} onChange={(init) => restart({ init })} />
          <ScalePad weight={net.init_weight ?? DEFAULT_NET.init_weight} bias={net.init_bias ?? DEFAULT_NET.init_bias} disabled={scheme === "classic"} onCommit={(init_weight, init_bias) => restart({ init_weight, init_bias })} />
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
