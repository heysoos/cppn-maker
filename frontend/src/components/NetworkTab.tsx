// Everything that shapes a CPPN layer's picture: the network diagram first, then its presets,
// inputs, layers, output, latent and seed. Settings come from settings/network.ts and share
// links with the diagram (see docs/ui-style.md).
import { useState } from "react";
import { ask, useUi } from "../actions";
import { Choice } from "../kit/Choice";
import { paletteCss } from "../palette/palette";
import { PaletteBar, PaletteWindow, WrapMix, paletteOf } from "../palette/PaletteWindow";
import { outputChannels, outputRestarts } from "../palette/window";
import { chooseImage } from "../net/socket";
import type { PresetRecipe } from "../presets";
import type { Command, CPPNLayer, ImageInput, NetworkSpec } from "../protocol";
import { randomLatent, randomWidths } from "../randomize";
import { newGestureId, useApp } from "../state/store";
import { Bars } from "../kit/Bars";
import { helpAttrs } from "../kit/help";
import { Setting } from "../kit/Setting";
import { NETWORK } from "../settings/network";
import { Button, IconButton, LockButton, NumberField, Section } from "./controls";
import { DiceIcon, SnapBackIcon, ZeroIcon } from "./icons";
import { Constellation } from "../kit/Constellation";
import { useTrainedLatent } from "../latent/trained";
import { InputsEditor, rollInputs } from "./InputsEditor";
import { ImageInputRow } from "./ImageInputRow";
import { inputColumns } from "../layers/imageInputs";
import { PresetGrid } from "./PresetGrid";
import { NetDiagram } from "./NetDiagram";
import { ActivationGlyph, defaultAct, nextAct, ShapeRows } from "./ShapeRows";
import { Variations } from "./Variations";
import { StartingWeights, WeightsActions } from "./StartingWeights";
import { FourierPicture, WaveMix } from "../kit/FourierPicture";
import { setFold } from "../kit/fold";
import { sectionFor } from "../kit/netEdit";

type NetProps = Extract<Command, { op: "set_net" }>["props"];

// Three discs sized to the tile's height, so all three show however wide the tile is.
const DISC = (colour: string, x: string, y: string) => `radial-gradient(circle at calc(50% ${x} * var(--tile-pic)) ${y}, ${colour} 0 calc(.28 * var(--tile-pic)), transparent calc(.28 * var(--tile-pic) + 1px))`;
const RGB_PICTURE = [DISC("var(--c-chan-r)", "- .22", "38%"), DISC("var(--c-chan-g)", "+ .22", "38%"), DISC("var(--c-chan-b)", "+ 0", "66%")].join(", ");

const newSeed = () => Math.floor(Math.random() * 1_000_000);
const ACTIVATION_ICON: Record<string, string> = { tanh: "tanh", sine: "sin", mfn: "gabor" };

export function NetworkTab({ layer }: { layer: CPPNLayer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const [showVariations, setShowVariations] = useState(false);
  const paletteOpen = useUi((s) => s.dialog === "palette");
  const net = layer.net;
  const id = layer.id;
  const set = (props: NetProps, gesture?: string) => sendCmd({ op: "set_net", id, props }, gesture);

  /** Changes that rebuild the network throw away training: ask first when there is some. */
  const mayRestart = async () =>
    layer.trained_steps === 0 ||
    (await ask("Start this layer again?", `It has been trained for ${layer.trained_steps} steps. This change starts its network again from the seed. You can undo it.`, "Start again"));
  /** Whether the change went ahead: a trained layer asks first. */
  const restart = async (props: NetProps) => {
    if (!(await mayRestart())) return false;
    set(props);
    return true;
  };
  /** A preset is the whole recipe (already merged with what is locked), its latent and its weights: one undo step. */
  const applyPreset = async (recipe: PresetRecipe) => {
    if (await mayRestart()) sendCmd({ op: "apply_preset", id, name: recipe.name, props: recipe.props, z: recipe.z });
  };
  /** No prompt for the colour model, which is tried out a lot: undo brings the training back. */
  const setOutput = (output: NetworkSpec["output"]) => {
    if (output === net.output) return;
    set({ output });
    if (layer.trained_steps > 0 && outputRestarts(net.output, output)) useApp.getState().notify("Network started again · Undo to get it back");
  };
  const reseed = async (seed: number) => {
    if (await mayRestart()) sendCmd({ op: "reseed", id, seed });
  };

  const trainedZ = useTrainedLatent(id);
  const setZ = (index: number, value: number, gesture: string) => {
    const z = layer.z.slice();
    z[index] = value;
    sendCmd({ op: "set_z", id, z }, gesture);
  };
  const addImageInput = async () => {
    const asset = await chooseImage();
    if (asset && (await mayRestart())) set({ image_inputs: [...net.image_inputs, { asset: asset.id, gain: 1 }] });
  };

  /** New seed, shape, inputs, input scale and latent in one undo step; anything locked stays as it is. */
  const randomize = async () => {
    if (!(await mayRestart())) return;
    const locks = useApp.getState().locks;
    const locked = (name: string) => !!locks[`${id}/${name}`];
    const gesture = newGestureId();
    const props: NetProps = {};
    const fixed = new Map<number, number>();
    net.widths.forEach((w, i) => locked(`w${i}`) && fixed.set(i, w));
    if (!locked("shape")) props.widths = randomWidths(inputColumns(net), net.z_dim, fixed);
    const inputs = rollInputs(net.inputs, (i) => locked(`input${i}`) || locked("inputs"), net.normalize_inputs);
    if (inputs.join("\n") !== net.inputs.join("\n")) props.inputs = inputs;
    if (!locked("zoom")) props.coord_scale = +Math.exp(Math.log(0.6) + Math.random() * Math.log(8 / 0.6)).toFixed(2);
    if (Object.keys(props).length) set(props, gesture);
    if (!locked("seed")) {
      sendCmd({ op: "reseed", id, seed: newSeed() }, gesture);
      if (locked("latent")) sendCmd({ op: "set_z", id, z: layer.z }, gesture); // a new seed draws a new latent
    } else if (!locked("latent")) sendCmd({ op: "set_z", id, z: randomLatent(layer.z.length) }, gesture);
  };

  const cycleAct = (i: number) => {
    const act = (j: number) => net.activations?.[j] ?? defaultAct(j);
    set({ activations: net.widths.map((_, j) => (j === i ? nextAct(act(i)) : act(j))) });
  };
  /** A diagram pill was clicked: open its section, bring its setting into view and start editing it. */
  const pick = (link: string) => {
    setFold(sectionFor(link), true);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = [...document.querySelectorAll<HTMLElement>(`[data-link="${link}"]`)].find((e) => !e.closest(".net-diagram"));
        if (!el) return;
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        const field = el.querySelector<HTMLInputElement | HTMLTextAreaElement>("input:not([type=range]), textarea");
        field?.focus({ preventScroll: true });
        field?.select();
        el.removeAttribute("data-flash");
        void el.offsetWidth; // restart the flash
        el.setAttribute("data-flash", "");
        setTimeout(() => el.removeAttribute("data-flash"), 1000);
      }),
    );
  };
  const lockedWidths = () => new Map(net.widths.flatMap((w, i) => (useApp.getState().locks[`${id}/w${i}`] ? [[i, w] as [number, number]] : [])));
  const outputPictures: Record<NetworkSpec["output"], string> = {
    rgb: RGB_PICTURE + ", var(--c-well)",
    oklab: "radial-gradient(closest-side, var(--c-ink-faint), transparent), var(--g-oklab-wheel)",
    hsv: "radial-gradient(closest-side, var(--c-ink-faint), transparent), var(--g-hue-wheel)",
    mono: paletteCss(paletteOf(net), 16),
  };

  return (
    <>
      <Section
        title="Network"
        actions={
          <div className="row">
            <IconButton title="Randomise the shape" help="A new random shape. Locked layers stay." onClick={() => void restart({ widths: randomWidths(inputColumns(net), net.z_dim, lockedWidths()) })}>
              <DiceIcon />
            </IconButton>
            <LockButton lockKey={`${id}/shape`} what="The whole shape" />
          </div>
        }
      >
        <NetDiagram layer={layer} onCycleAct={cycleAct} onWidths={(widths) => void restart({ widths })} onOutput={(output) => void restart({ output })} onPick={pick} />
        <Setting spec={NETWORK.zoom} value={net.coord_scale} lockKey={`${id}/zoom`} onChange={(coord_scale, g) => set({ coord_scale }, g)} />
        <Setting spec={NETWORK.z_scale} label="Latent scale" link="z" value={net.z_scale} onChange={(z_scale, g) => set({ z_scale }, g)} />
        <div className="row seed-row" {...helpAttrs("Seed", "Picks the starting weights. Same seed, same picture.")}>
          <NumberField label="Seed" value={net.seed} digits={0} onCommit={(seed) => void reseed(Math.round(seed))} />
          <IconButton title="New random seed" onClick={() => void reseed(newSeed())}>
            <DiceIcon />
          </IconButton>
          <LockButton lockKey={`${id}/seed`} what="Seed" />
          <Button onClick={() => void randomize()} help="New seed, shape, inputs, input scale and latent. Locked settings stay as they are.">
            <DiceIcon /> Randomise
          </Button>
          <Button onClick={() => setShowVariations((v) => !v)} help="Browse alternatives side by side.">
            {showVariations ? "Hide variations" : "Variations"}
          </Button>
        </div>
        {showVariations && <Variations layer={layer} mayRestart={mayRestart} />}
      </Section>

      <Section title="Presets" folded help="Built-in: a shape, the rest at defaults. Saved: shape, inputs, zoom, output; weights if kept, else from the seed.">
        <PresetGrid layer={layer} onApply={(recipe) => void applyPreset(recipe)} />
      </Section>

      <Section title="Inputs" actions={<LockButton lockKey={`${id}/inputs`} what="All inputs" />}>
        <InputsEditor layer={layer} setNet={set} mayRestart={mayRestart} onAddImage={() => void addImageInput()}>
          {net.image_inputs.map((_, i) => {
            const replace = (input: ImageInput) => net.image_inputs.map((x, j) => (j === i ? input : x));
            return (
              <ImageInputRow
                key={i}
                layer={layer}
                index={i}
                onChange={(input, g) => set({ image_inputs: replace(input) }, g)}
                onChannels={(channels) => void restart({ image_inputs: replace({ ...net.image_inputs[i], channels }) })}
                onRemove={() => void restart({ image_inputs: net.image_inputs.filter((_, j) => j !== i) })}
              />
            );
          })}
        </InputsEditor>
      </Section>

      <Section title="Layers" folded>
        <ShapeRows layer={layer} onWidths={(widths) => void restart({ widths })} onActivations={(activations) => set({ activations })} />
        <Setting
          spec={NETWORK.activation}
          value={net.activation}
          columns={3}
          options={NETWORK.activation.options.map((o) => ({ ...o, icon: <ActivationGlyph name={ACTIVATION_ICON[o.value]} width={48} height={20} /> }))}
          onChange={(activation) => void restart(activation === "tanh" ? { activation } : { activation, fourier: false })}
        />
        {net.activation === "mfn" ? (
          <Setting spec={NETWORK.mfn_omega} value={net.first_omega0} onChange={(first_omega0) => void restart({ first_omega0 })} />
        ) : net.activation === "sine" ? (
          <>
            <Setting spec={NETWORK.first_omega0} value={net.first_omega0} onChange={(first_omega0) => void restart({ first_omega0 })} />
            <Setting spec={NETWORK.hidden_omega0} value={net.hidden_omega0} onChange={(hidden_omega0) => void restart({ hidden_omega0 })} />
          </>
        ) : (
          <>
            <Setting spec={NETWORK.fourier} value={net.fourier} onChange={(fourier) => void restart({ fourier })} />
            {net.fourier && (
              <>
                <Setting
                  spec={NETWORK.fourier_mode}
                  value={net.fourier_mode ?? "classic"}
                  columns={5}
                  options={NETWORK.fourier_mode.options.map((o) => ({ ...o, icon: <WaveMix mode={o.value} scale={net.fourier_scale} seed={net.seed} reach={net.coord_scale} /> }))}
                  onChange={(fourier_mode) => void restart({ fourier_mode })}
                />
                <Setting spec={NETWORK.fourier_dim} value={net.fourier_dim} onChange={(v) => void restart({ fourier_dim: Math.max(1, Math.round(v)) })} />
                <Setting spec={NETWORK.fourier_scale} value={net.fourier_scale} onChange={(fourier_scale) => void restart({ fourier_scale })} />
                <FourierPicture count={net.fourier_dim} scale={net.fourier_scale} seed={net.seed} reach={net.coord_scale} mode={net.fourier_mode ?? "classic"} />
              </>
            )}
          </>
        )}
      </Section>

      <Section title="Weights" actions={<WeightsActions layer={layer} />}>
        <StartingWeights layer={layer} restart={restart} reseed={() => void reseed(newSeed())} />
      </Section>

      <Section title="Output" actions={<LockButton lockKey={`${id}/output`} what="Colour output" />}>
        <div data-link="out">
          <Setting spec={NETWORK.output} bare value={net.output} columns={4} options={NETWORK.output.options.map((o) => ({ ...o, picture: outputPictures[o.value], link: "out" }))} onChange={setOutput} />
        </div>
        <div className="kit-block">
          <div className="kit-label">Alpha</div>
          <Choice
            label="Alpha"
            help={NETWORK.alpha.help}
            restarts
            value={net.alpha ? "on" : "off"}
            options={[
              { value: "off", label: "Opaque", picture: "var(--c-ink-faint)" },
              { value: "on", label: "See-through", picture: "radial-gradient(circle, var(--c-ink-faint) 0 40%, transparent 42%), var(--checker)" },
            ]}
            onPick={(v) => void restart({ alpha: v === "on" })}
            onReset={() => void restart({ alpha: false })}
          />
        </div>
        <div className="chan-line" {...helpAttrs("Network outputs", "What the network's last layer puts out, one value per pixel each.")}>
          Outputs
          {outputChannels(net.output, net.alpha).map((c) => (
            <span key={c.letter} className="chan" style={{ background: c.fill }}>
              {c.letter}
            </span>
          ))}
        </div>
        {net.output === "mono" && (
          <div className="kit-block">
            <PaletteBar pal={paletteOf(net)} onOpen={() => useUi.getState().open("palette")} />
            <WrapMix pal={paletteOf(net)} onChange={(props) => set(props)} />
          </div>
        )}
        {paletteOpen && net.output === "mono" && <PaletteWindow layer={layer} onClose={() => useUi.getState().open(null)} />}
      </Section>

      <Section
        title="Latent"
        folded
        actions={
          <div className="row">
            {trainedZ && trainedZ.length === layer.z.length && (
              <IconButton title="Back to the trained values" help="The latent values this layer last trained with." disabled={trainedZ.every((v, i) => v === layer.z[i])} onClick={() => sendCmd({ op: "set_z", id, z: trainedZ })}>
                <SnapBackIcon />
              </IconButton>
            )}
            <IconButton title="Randomise" help="A new random latent vector." onClick={() => sendCmd({ op: "set_z", id, z: randomLatent(layer.z.length) })}>
              <DiceIcon />
            </IconButton>
            <IconButton title="Zero" help="Set every latent value to zero." onClick={() => sendCmd({ op: "set_z", id, z: layer.z.map(() => 0) })}>
              <ZeroIcon />
            </IconButton>
            <LockButton lockKey={`${id}/latent`} what="The latent" />
          </div>
        }
      >
        {layer.z.length >= 3 ? (
          <Constellation values={layer.z} min={NETWORK.latent.min} max={NETWORK.latent.max} resetTo={NETWORK.latent.default} trained={trainedZ} link="z" onChange={(z, g) => sendCmd({ op: "set_z", id, z }, g)} />
        ) : (
          <Bars values={layer.z} min={NETWORK.latent.min} max={NETWORK.latent.max} resetTo={NETWORK.latent.default} label="Latent" help="Each bar is one latent value. Changing them morphs the picture without changing its character." link="z" onChange={setZ} />
        )}
        <Setting spec={NETWORK.z_dim} value={net.z_dim} onChange={(v) => void restart({ z_dim: Math.max(1, Math.round(v)) })} />
      </Section>

    </>
  );
}
