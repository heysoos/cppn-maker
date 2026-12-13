// Everything that shapes a CPPN layer's picture: its architecture, inputs, latent vector and output.
import { useState } from "react";
import { chooseImage } from "../net/socket";
import type { Command, CPPNLayer, GradientStop, Warp } from "../protocol";
import { useApp } from "../state/store";
import { Button, IconButton, NumberField, Section, Select, Slider, TextField, Toggle } from "./controls";
import { DiceIcon, PlusIcon, TrashIcon } from "./icons";
import { Variations } from "./Variations";

type NetProps = Extract<Command, { op: "set_net" }>["props"];

function parseWidths(text: string): number[] | null {
  const parts = text.split(/[\s,]+/).filter(Boolean).map(Number);
  return parts.length && parts.every((n) => Number.isInteger(n) && n > 0) ? parts : null;
}

export function NetworkTab({ layer }: { layer: CPPNLayer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const notify = useApp((s) => s.notify);
  const presets = useApp((s) => s.presets);
  const [showVariations, setShowVariations] = useState(false);
  const net = layer.net;
  const set = (props: NetProps, gesture?: string) => sendCmd({ op: "set_net", id: layer.id, props }, gesture);
  const presetName = Object.keys(presets).find((name) => presets[name].join() === net.widths.join()) ?? "custom";

  const setZ = (index: number, value: number, gesture: string) => {
    const z = layer.z.slice();
    z[index] = value;
    sendCmd({ op: "set_z", id: layer.id, z }, gesture);
  };
  const setWarp = (index: number, patch: Partial<Warp>) => set({ warps: net.warps.map((w, i) => (i === index ? { ...w, ...patch } : w)) });
  const setStop = (index: number, patch: Partial<{ pos: number; colour: string }>, gesture?: string) =>
    set({ gradient: net.gradient.map((s, i) => (i === index ? ([patch.pos ?? s[0], patch.colour ?? s[1]] as GradientStop) : s)) }, gesture);

  const addImageInput = async () => {
    const asset = await chooseImage();
    if (asset) set({ image_inputs: [...net.image_inputs, { asset: asset.id, gain: 1 }] });
  };

  return (
    <>
      <Section
        title="Picture"
        actions={
          <Button onClick={() => setShowVariations((v) => !v)} title="Browse alternatives">
            {showVariations ? "Hide variations" : "Variations"}
          </Button>
        }
      >
        {showVariations && <Variations layer={layer} />}
        <div className="row">
          <NumberField label="Seed" value={net.seed} digits={0} onCommit={(seed) => sendCmd({ op: "reseed", id: layer.id, seed: Math.round(seed) })} />
          <IconButton title="New random seed" onClick={() => sendCmd({ op: "reseed", id: layer.id, seed: Math.floor(Math.random() * 1_000_000) })}>
            <DiceIcon />
          </IconButton>
        </div>
        <Slider label="Zoom" value={net.coord_scale} min={0.05} max={40} log digits={2} suffix="×" onChange={(coord_scale, g) => set({ coord_scale }, g)} />
        <p className="hint">Higher zoom shows more of the pattern; lower zoom moves in on its centre.</p>
      </Section>

      <Section title="Network">
        <Select
          label="Preset"
          value={presetName}
          options={[...Object.keys(presets), ...(presetName === "custom" ? ["custom"] : [])]}
          onChange={(name) => presets[name] && set({ widths: presets[name] })}
        />
        <TextField
          label="Layer widths"
          value={net.widths.join(", ")}
          onCommit={(text) => {
            const widths = parseWidths(text);
            if (widths) set({ widths });
            else notify("Layer widths must be whole numbers separated by commas, such as 512, 64, 3.", "error");
          }}
        />
        <Select
          label="Activation"
          value={net.activation}
          options={[
            { value: "tanh", label: "Tanh" },
            { value: "sine", label: "Sine (SIREN)" },
          ]}
          onChange={(activation) => set(activation === "sine" ? { activation, fourier: false } : { activation })}
        />
        {net.activation === "sine" ? (
          <>
            <Slider label="First ω₀" value={net.first_omega0} min={1} max={300} log digits={1} onChange={(first_omega0, g) => set({ first_omega0 }, g)} />
            <Slider label="Hidden ω₀" value={net.hidden_omega0} min={1} max={100} log digits={1} onChange={(hidden_omega0, g) => set({ hidden_omega0 }, g)} />
          </>
        ) : (
          <>
            <Toggle label="Fourier features" checked={net.fourier} onChange={(fourier) => set({ fourier })} />
            {net.fourier && (
              <>
                <NumberField label="Feature count" value={net.fourier_dim} digits={0} onCommit={(v) => set({ fourier_dim: Math.max(1, Math.round(v)) })} />
                <Slider label="Feature scale" value={net.fourier_scale} min={0.1} max={20} log onChange={(fourier_scale, g) => set({ fourier_scale }, g)} />
              </>
            )}
          </>
        )}
        <p className="hint">Changing the widths, activation or Fourier settings starts the layer again from its seed.</p>
      </Section>

      <Section
        title="Inputs"
        actions={
          <>
            <IconButton title="Add a warped coordinate" onClick={() => set({ warps: [...net.warps, { source: "x", fn: "sin", frequency: 2 }] })}>
              <PlusIcon />
            </IconButton>
          </>
        }
      >
        <div className="row">
          <Toggle label="x" checked={net.use_x} onChange={(use_x) => set({ use_x })} />
          <Toggle label="y" checked={net.use_y} onChange={(use_y) => set({ use_y })} />
          <Toggle label="Distance from centre" checked={net.use_r} onChange={(use_r) => set({ use_r })} />
        </div>
        {net.warps.map((warp, i) => (
          <div className="row warp" key={i}>
            <Select value={warp.fn} options={["sin", "cos", "abs"] as const} onChange={(fn) => setWarp(i, { fn })} />
            <span className="of">of</span>
            <Select value={warp.source} options={["x", "y", "r"] as const} onChange={(source) => setWarp(i, { source })} />
            {warp.fn !== "abs" && <NumberField value={warp.frequency} digits={2} suffix="×" onCommit={(frequency) => setWarp(i, { frequency })} />}
            <IconButton title="Remove this input" onClick={() => set({ warps: net.warps.filter((_, j) => j !== i) })}>
              <TrashIcon />
            </IconButton>
          </div>
        ))}
        {net.image_inputs.map((input, i) => (
          <div className="row" key={`${input.asset}-${i}`}>
            <Slider
              label={`Image ${i + 1}`}
              value={input.gain}
              min={-5}
              max={5}
              onChange={(gain, g) => set({ image_inputs: net.image_inputs.map((x, j) => (j === i ? { ...x, gain } : x)) }, g)}
            />
            <IconButton title="Remove this image input" onClick={() => set({ image_inputs: net.image_inputs.filter((_, j) => j !== i) })}>
              <TrashIcon />
            </IconButton>
          </div>
        ))}
        <Button onClick={addImageInput} title="Feed an image's brightness into the network as an extra coordinate">
          Add an image as an input
        </Button>
      </Section>

      <Section title="Output">
        <Select
          label="Colour"
          value={net.output}
          options={[
            { value: "rgb", label: "RGB" },
            { value: "hsv", label: "HSV" },
            { value: "mono", label: "One channel through a gradient" },
            { value: "rgba", label: "RGB with its own transparency" },
          ]}
          onChange={(output) => set({ output })}
        />
        {net.output === "mono" && (
          <div className="gradient">
            <div className="gradient-bar" style={{ backgroundImage: `linear-gradient(90deg, ${net.gradient.map(([p, c]) => `${c} ${p * 100}%`).join(", ")})` }} />
            {net.gradient.map(([pos, colour], i) => (
              <div className="row" key={i}>
                <input type="color" className="swatch" value={colour} onChange={(e) => setStop(i, { colour: e.target.value }, `gradient-${layer.id}-${i}`)} aria-label={`Colour of stop ${i + 1}`} />
                <NumberField value={pos * 100} digits={0} suffix="%" onCommit={(p) => setStop(i, { pos: Math.min(1, Math.max(0, p / 100)) })} />
                <IconButton title="Remove this colour" disabled={net.gradient.length <= 2} onClick={() => set({ gradient: net.gradient.filter((_, j) => j !== i) })}>
                  <TrashIcon />
                </IconButton>
              </div>
            ))}
            <Button onClick={() => set({ gradient: [...net.gradient, [1, net.gradient[net.gradient.length - 1][1]]] })}>Add a colour</Button>
          </div>
        )}
      </Section>

      <Section
        title="Latent"
        actions={
          <Button onClick={() => sendCmd({ op: "set_z", id: layer.id, z: layer.z.map(() => 0) })} title="Set every latent value to zero">
            Zero
          </Button>
        }
      >
        <Slider label="Strength" value={net.z_scale} min={0} max={6} onChange={(z_scale, g) => set({ z_scale }, g)} />
        <NumberField label="Dimensions" value={net.z_dim} digits={0} onCommit={(v) => set({ z_dim: Math.max(1, Math.round(v)) })} />
        <div className="z-grid">
          {layer.z.map((value, i) => (
            <Slider key={i} label={`z${i + 1}`} value={value} min={-3} max={3} onChange={(v, g) => setZ(i, v, g)} />
          ))}
        </div>
      </Section>
    </>
  );
}
