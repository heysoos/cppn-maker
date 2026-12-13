// Everything that shapes a CPPN layer's picture: its seed, inputs, architecture, latent vector
// and colour output. Controls follow the website's CPPN panel: drag a row to change it,
// right-click to reset, lock what you like, then Randomize the rest.
import { useState } from "react";
import { ask } from "../actions";
import { chooseImage } from "../net/socket";
import type { PresetRecipe } from "../presets";
import { DEFAULT_NET, type Command, type CPPNLayer, type GradientStop } from "../protocol";
import { randomLatent, randomWidths } from "../randomize";
import { newGestureId, useApp } from "../state/store";
import { Button, IconButton, LockButton, NumberField, Section, Segmented, Slider, Toggle } from "./controls";
import { DiceIcon, TrashIcon } from "./icons";
import { InputsEditor, rollInputs } from "./InputsEditor";
import { PresetGrid } from "./PresetGrid";
import { ShapeRows } from "./ShapeRows";
import { Variations } from "./Variations";

type NetProps = Extract<Command, { op: "set_net" }>["props"];

const newSeed = () => Math.floor(Math.random() * 1_000_000);

export function NetworkTab({ layer }: { layer: CPPNLayer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const [showVariations, setShowVariations] = useState(false);
  const net = layer.net;
  const id = layer.id;
  const set = (props: NetProps, gesture?: string) => sendCmd({ op: "set_net", id, props }, gesture);

  /** Changes that rebuild the network throw away training: ask first when there is some. */
  const mayRestart = async () =>
    layer.trained_steps === 0 ||
    (await ask("Start this layer again?", `It has been trained for ${layer.trained_steps} steps. This change starts its network again from the seed. You can undo it.`, "Start again"));
  const restart = async (props: NetProps) => {
    if (await mayRestart()) set(props);
  };
  /** A preset is the whole recipe (already merged with what is locked), its latent and its weights: one undo step. */
  const applyPreset = async (recipe: PresetRecipe) => {
    if (await mayRestart()) sendCmd({ op: "apply_preset", id, name: recipe.name, props: recipe.props, z: recipe.z });
  };
  const reseed = async (seed: number) => {
    if (await mayRestart()) sendCmd({ op: "reseed", id, seed });
  };

  const setZ = (index: number, value: number, gesture: string) => {
    const z = layer.z.slice();
    z[index] = value;
    sendCmd({ op: "set_z", id, z }, gesture);
  };
  const setStop = (index: number, patch: Partial<{ pos: number; colour: string }>, gesture?: string) =>
    set({ gradient: net.gradient.map((s, i) => (i === index ? ([patch.pos ?? s[0], patch.colour ?? s[1]] as GradientStop) : s)) }, gesture);
  const addImageInput = async () => {
    const asset = await chooseImage();
    if (asset && (await mayRestart())) set({ image_inputs: [...net.image_inputs, { asset: asset.id, gain: 1 }] });
  };

  /** New seed, shape, inputs, zoom and latent in one undo step; anything locked stays as it is. */
  const randomize = async () => {
    if (!(await mayRestart())) return;
    const locks = useApp.getState().locks;
    const locked = (name: string) => !!locks[`${id}/${name}`];
    const gesture = newGestureId();
    const props: NetProps = {};
    const fixed = new Map<number, number>();
    net.widths.forEach((w, i) => locked(`w${i}`) && fixed.set(i, w));
    if (!locked("shape")) props.widths = randomWidths(net.inputs.length + net.image_inputs.length, net.z_dim, fixed);
    const inputs = rollInputs(net.inputs, (i) => locked(`input${i}`) || locked("inputs"), net.normalize_inputs);
    if (inputs.join("\n") !== net.inputs.join("\n")) props.inputs = inputs;
    if (!locked("zoom")) props.coord_scale = +Math.exp(Math.log(0.6) + Math.random() * Math.log(8 / 0.6)).toFixed(2);
    if (Object.keys(props).length) set(props, gesture);
    if (!locked("seed")) {
      sendCmd({ op: "reseed", id, seed: newSeed() }, gesture);
      if (locked("latent")) sendCmd({ op: "set_z", id, z: layer.z }, gesture); // a new seed draws a new latent
    } else if (!locked("latent")) sendCmd({ op: "set_z", id, z: randomLatent(layer.z.length) }, gesture);
  };

  return (
    <>
      <Section title="Presets">
        <PresetGrid layer={layer} onApply={(recipe) => void applyPreset(recipe)} />
      </Section>

      <Section
        title="Pattern"
        actions={
          <div className="row">
            <Button onClick={() => void randomize()} title="New seed, shape, inputs, zoom and latent. Locked settings stay as they are.">
              <DiceIcon /> Randomize
            </Button>
            <Button onClick={() => setShowVariations((v) => !v)} title="Browse alternatives">
              {showVariations ? "Hide variations" : "Variations"}
            </Button>
          </div>
        }
      >
        {showVariations && <Variations layer={layer} mayRestart={mayRestart} />}
        <div className="row">
          <NumberField label="Seed" value={net.seed} digits={0} onCommit={(seed) => void reseed(Math.round(seed))} />
          <IconButton title="New random seed" onClick={() => void reseed(newSeed())}>
            <DiceIcon />
          </IconButton>
          <LockButton lockKey={`${id}/seed`} what="Seed" />
        </div>
        <Slider label="Zoom" value={net.coord_scale} min={0.05} max={40} log suffix="×" resetTo={DEFAULT_NET.coord_scale} lockKey={`${id}/zoom`} onChange={(coord_scale, g) => set({ coord_scale }, g)} />
        <p className="hint">Drag a row to change it, right-click to reset it, Alt-click to lock it. Randomize and presets leave locked settings alone.</p>
      </Section>

      <Section
        title="Inputs"
        actions={<LockButton lockKey={`${id}/inputs`} what="All inputs" />}
      >
        <InputsEditor layer={layer} setNet={set} mayRestart={mayRestart} />
        {net.image_inputs.map((input, i) => (
          <div className="row" key={`${input.asset}-${i}`}>
            <Slider label={`Image ${i + 1}`} value={input.gain} min={-5} max={5} resetTo={1} onChange={(gain, g) => set({ image_inputs: net.image_inputs.map((x, j) => (j === i ? { ...x, gain } : x)) }, g)} />
            <IconButton title="Remove this image input" onClick={() => void restart({ image_inputs: net.image_inputs.filter((_, j) => j !== i) })}>
              <TrashIcon />
            </IconButton>
          </div>
        ))}
        <div className="row">
          <Button onClick={addImageInput} title="Feed an image's brightness into the network as one more input">
            Add an image as an input
          </Button>
        </div>
      </Section>

      <Section
        title="Network"
        actions={
          <div className="row">
            <IconButton title="Roll a new shape (locked layers stay)" onClick={() => void restart({ widths: randomWidths(net.inputs.length + net.image_inputs.length, net.z_dim, new Map(net.widths.flatMap((w, i) => (useApp.getState().locks[`${id}/w${i}`] ? [[i, w] as [number, number]] : [])))) })}>
              <DiceIcon />
            </IconButton>
            <LockButton lockKey={`${id}/shape`} what="The whole shape" />
          </div>
        }
      >
        <ShapeRows layer={layer} onWidths={(widths) => void restart({ widths })} onActivations={(activations) => set({ activations })} />
        <Segmented
          label="Activation"
          value={net.activation}
          resetTo="tanh"
          options={[
            { value: "tanh", label: "Tanh" },
            { value: "sine", label: "Sine (SIREN)" },
          ]}
          onChange={(activation) => void restart(activation === "sine" ? { activation, fourier: false } : { activation })}
        />
        {net.activation === "sine" ? (
          <>
            <Slider label="First ω₀" value={net.first_omega0} min={1} max={300} log digits={1} commitOnRelease resetTo={DEFAULT_NET.first_omega0} onChange={(first_omega0) => void restart({ first_omega0 })} />
            <Slider label="Hidden ω₀" value={net.hidden_omega0} min={1} max={100} log digits={1} commitOnRelease resetTo={DEFAULT_NET.hidden_omega0} onChange={(hidden_omega0) => void restart({ hidden_omega0 })} />
          </>
        ) : (
          <>
            <Toggle label="Fourier features" checked={net.fourier} resetTo={false} onChange={(fourier) => void restart({ fourier })} />
            {net.fourier && (
              <>
                <NumberField label="Feature count" value={net.fourier_dim} digits={0} resetTo={DEFAULT_NET.fourier_dim} onCommit={(v) => void restart({ fourier_dim: Math.max(1, Math.round(v)) })} />
                <Slider label="Feature scale" value={net.fourier_scale} min={0.1} max={20} log commitOnRelease resetTo={DEFAULT_NET.fourier_scale} onChange={(fourier_scale) => void restart({ fourier_scale })} />
              </>
            )}
          </>
        )}
        <p className="hint">Changing the shape, the activation or the number of inputs starts the layer again from its seed.</p>
      </Section>

      <Section title="Output" actions={<LockButton lockKey={`${id}/output`} what="Colour output" />}>
        <Segmented
          label="Colour"
          value={net.output}
          resetTo="rgb"
          options={[
            { value: "rgb", label: "RGB" },
            { value: "hsv", label: "HSV" },
            { value: "mono", label: "Gradient" },
            { value: "rgba", label: "RGBA" },
          ]}
          onChange={(output) => void restart({ output })}
        />
        {net.output === "mono" && (
          <div className="gradient">
            <div className="gradient-bar" style={{ backgroundImage: `linear-gradient(90deg, ${net.gradient.map(([p, c]) => `${c} ${p * 100}%`).join(", ")})` }} />
            {net.gradient.map(([pos, colour], i) => (
              <div className="row" key={i}>
                <input type="color" className="swatch" value={colour} onChange={(e) => setStop(i, { colour: e.target.value }, `gradient-${id}-${i}`)} aria-label={`Colour of stop ${i + 1}`} />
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
          <div className="row">
            <Button onClick={() => sendCmd({ op: "set_z", id, z: randomLatent(layer.z.length) })} title="A new random latent vector">
              <DiceIcon /> Randomize
            </Button>
            <Button onClick={() => sendCmd({ op: "set_z", id, z: layer.z.map(() => 0) })} title="Set every latent value to zero">
              Zero
            </Button>
            <LockButton lockKey={`${id}/latent`} what="The latent" />
          </div>
        }
      >
        <Slider label="Strength" value={net.z_scale} min={0} max={6} resetTo={DEFAULT_NET.z_scale} onChange={(z_scale, g) => set({ z_scale }, g)} />
        <NumberField label="Dimensions" value={net.z_dim} digits={0} resetTo={DEFAULT_NET.z_dim} onCommit={(v) => void restart({ z_dim: Math.max(1, Math.round(v)) })} />
        <details className="fold">
          <summary>Individual values</summary>
          <div className="z-grid">
            {layer.z.map((value, i) => (
              <Slider key={i} label={`z${i + 1}`} value={value} min={-3} max={3} resetTo={0} onChange={(v, g) => setZ(i, v, g)} />
            ))}
          </div>
        </details>
      </Section>
    </>
  );
}
