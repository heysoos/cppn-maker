// What the network is fed: up to eight formulas over x, y, r and a, each with a thumbnail of what it
// looks like across the canvas. Ported from the website's inputs page: type a formula, or roll
// one; lock the ones you like before rolling the rest.
import { useEffect, useRef, useState } from "react";
import { MAX_INPUTS } from "../expr/compile";
import { evalProgram, makeVars } from "../expr/eval-js";
import { canonical, GEN_PRESETS, generateExpression, type GenSettings } from "../expr/generator";
import { GROUP_COLORS, OPS, type ExprGroup } from "../expr/optable";
import { tryParse } from "../expr/parser";
import { loadGenSettings, saveGenSettings } from "../expr/settings";
import { compiledFor } from "../expr/thumb";
import type { CPPNLayer } from "../protocol";
import { useApp } from "../state/store";
import { Button, IconButton, LockButton, Segmented, Slider, Toggle } from "./controls";
import { DiceIcon, TrashIcon } from "./icons";

const VAR_HINTS: [string, string][] = [
  ["x", "across, 0 at the centre"],
  ["y", "down, 0 at the centre"],
  ["r", "distance from the centre"],
  ["a", "angle around the centre (seam on the left)"],
];

/** Rolling taste: saved on this computer, with time and pointer inputs switched off (pictures here are still). */
export function generatorSettings(normalize: boolean): GenSettings {
  const settings = loadGenSettings();
  for (const k of ["t", "px", "py"] as const) settings.weights[k] = 0;
  return { ...settings, normalize };
}

/** Fresh formulas for every slot that is not locked. */
export function rollInputs(current: string[], locked: (i: number) => boolean, normalize: boolean): string[] {
  const settings = generatorSettings(normalize);
  const out = [...current];
  const taken = new Set(current.filter((_, i) => locked(i)).map(canonical));
  out.forEach((_, i) => {
    if (locked(i)) return;
    out[i] = generateExpression(settings, taken);
    taken.add(canonical(out[i]));
  });
  return out;
}

/** One formula across the canvas: mid-grey is 0, black -1, white +1. */
export function InputThumb({ source, aspect, scale, normalize, size = 40 }: { source: string; aspect: number; scale: number; normalize: boolean; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useApp((s) => s.theme);
  const w = aspect >= 1 ? size : Math.max(8, Math.round(size * aspect));
  const h = aspect >= 1 ? Math.max(8, Math.round(size / aspect)) : size;
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const compiled = compiledFor(source);
    if (!compiled) {
      g.clearRect(0, 0, w, h);
      g.globalAlpha = 0.4;
      g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--c-danger");
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
      return;
    }
    const image = g.createImageData(w, h);
    const { mid, half } = compiled.range;
    for (let j = 0; j < h; j++) {
      const y = (((j + 0.5) / h) * 2 - 1) * scale;
      for (let i = 0; i < w; i++) {
        const x = (((i + 0.5) / w) * 2 - 1) * aspect * scale;
        let v = evalProgram(compiled.prog, makeVars(x, y));
        if (normalize) v = (v - mid) / half;
        const grey = Math.round(Math.max(0, Math.min(1, v * 0.5 + 0.5)) * 255);
        const k = (j * w + i) * 4;
        image.data[k] = image.data[k + 1] = image.data[k + 2] = grey;
        image.data[k + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
  }, [source, aspect, scale, normalize, w, h, theme]);
  return <canvas ref={ref} className="input-thumb" width={w} height={h} style={{ width: w, height: h }} />;
}

function InputRow({ layer, index, aspect, onCommit, onRemove, onFocus }: { layer: CPPNLayer; index: number; aspect: number; onCommit: (text: string) => void; onRemove: (() => void) | null; onFocus: (el: HTMLInputElement) => void }) {
  const value = layer.net.inputs[index];
  const [text, setText] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value); // undo, a roll, or a preset changed it
  }, [value]);
  const parsed = tryParse(text);
  const error = "error" in parsed ? parsed.error.msg : compiledFor(text) ? null : "expression too long";
  return (
    <div className="input-row" data-bad={error ? true : undefined} data-link={`input:${index}`}>
      <InputThumb source={error ? value : text} aspect={aspect} scale={layer.net.coord_scale} normalize={layer.net.normalize_inputs} />
      <div className="input-main">
        <input
          className="text input-text"
          spellCheck={false}
          value={text}
          aria-label={`Input ${index + 1}`}
          onFocus={(e) => {
            focused.current = true;
            onFocus(e.target);
          }}
          onBlur={() => {
            focused.current = false;
            if (error) setText(value); // never leave a broken formula showing as if it were in use
          }}
          onChange={(e) => {
            const next = e.target.value;
            setText(next);
            if (!("error" in tryParse(next)) && compiledFor(next) && next !== value) onCommit(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            e.stopPropagation();
          }}
        />
        {error && <span className="input-error">{error}</span>}
      </div>
      <LockButton lockKey={`${layer.id}/input${index}`} what={`Input ${index + 1}`} />
      <IconButton title="Remove this input" disabled={!onRemove} onClick={() => onRemove?.()}>
        <TrashIcon />
      </IconButton>
    </div>
  );
}

const DEFAULT_INPUTS = ["x", "y", "r"] as const;

export function InputsEditor({ layer, setNet, mayRestart }: { layer: CPPNLayer; setNet: (props: { inputs?: string[]; normalize_inputs?: boolean }, gesture?: string) => void; mayRestart: () => Promise<boolean> }) {
  const canvas = useApp((s) => s.doc!.canvas);
  const locks = useApp((s) => s.locks);
  const aspect = canvas.width_px / canvas.height_px;
  const inputs = layer.net.inputs;
  const lastFocused = useRef<HTMLInputElement | null>(null);
  const [gen, setGen] = useState(() => generatorSettings(layer.net.normalize_inputs));
  const [preset, setPreset] = useState<keyof typeof GEN_PRESETS | "custom">("custom");
  const isLocked = (i: number) => !!locks[`${layer.id}/input${i}`];

  const updateGen = (next: GenSettings) => {
    setGen(next);
    saveGenSettings(next);
  };
  const insert = (snippet: string) => {
    const el = lastFocused.current;
    if (!el || !el.isConnected) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    // let React's onChange see it, so validation and commit run as if it were typed
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(el, el.value.slice(0, start) + snippet + el.value.slice(end));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
    const caret = start + (snippet.endsWith("()") ? snippet.length - 1 : snippet.length);
    el.setSelectionRange(caret, caret);
  };

  const isDefault = inputs.join("\n") === DEFAULT_INPUTS.join("\n") && !layer.net.normalize_inputs;
  /** Back to x, y, r. A different number of inputs rebuilds the network, so that asks first. */
  const reset = async () => {
    if (inputs.length === DEFAULT_INPUTS.length || (await mayRestart())) setNet({ inputs: [...DEFAULT_INPUTS], normalize_inputs: false });
  };

  const groups: Exclude<ExprGroup, "typed">[] = ["smooth", "discrete"];
  return (
    <div className="inputs-editor">
      <div className="row inputs-head">
        <span className="hint">
          {inputs.length} of {MAX_INPUTS}
        </span>
        <Toggle label="Normalise" checked={layer.net.normalize_inputs} onChange={(normalize_inputs) => setNet({ normalize_inputs })} resetTo={false} />
        <Button onClick={() => setNet({ inputs: rollInputs(inputs, isLocked, layer.net.normalize_inputs) })} title="New formulas for every input that is not locked">
          <DiceIcon /> Randomise
        </Button>
        <Button onClick={() => void reset()} disabled={isDefault} title="Back to the default inputs: x, y and r, not normalised">
          Reset
        </Button>
      </div>
      {inputs.map((_, i) => (
        <InputRow
          key={i}
          layer={layer}
          index={i}
          aspect={aspect}
          onFocus={(el) => {
            lastFocused.current = el;
          }}
          onCommit={(text) => setNet({ inputs: inputs.map((s, j) => (j === i ? text : s)) }, `input-${layer.id}-${i}`)}
          onRemove={
            inputs.length > 1
              ? async () => {
                  if (await mayRestart()) setNet({ inputs: inputs.filter((_, j) => j !== i) });
                }
              : null
          }
        />
      ))}
      <div className="row">
        <Button
          disabled={inputs.length >= MAX_INPUTS}
          onClick={async () => {
            if (await mayRestart()) setNet({ inputs: [...inputs, generateExpression(generatorSettings(layer.net.normalize_inputs), new Set(inputs.map(canonical)))] });
          }}
          title="Adding or removing an input starts the network again from its seed"
        >
          + Input
        </Button>
      </div>
      <div className="expr-hints">
        {VAR_HINTS.map(([name, desc]) => (
          <button type="button" key={name} className="expr-chip" style={{ borderColor: GROUP_COLORS.spatial }} title={desc} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(name)}>
            {name}
          </button>
        ))}
        {groups.flatMap((group) =>
          OPS.filter((op) => op.group === group).map((op) => (
            <button type="button" key={op.name} className="expr-chip" style={{ borderColor: GROUP_COLORS[group] }} title={`${op.sig}: ${op.desc}`} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`${op.name}()`)}>
              {op.name}
            </button>
          )),
        )}
      </div>
      <p className="hint">Click a formula, then a name to insert it. Also + - * / ^, numbers, pi and e. Thumbnails show each input across the canvas at the current zoom.</p>
      <details className="fold">
        <summary>What Randomise makes</summary>
        <Slider label="Complexity" value={gen.complexity} min={0} max={1} resetTo={0.5} onChange={(complexity) => updateGen({ ...gen, complexity })} />
        <Segmented
          label="Vocabulary"
          value={preset}
          options={[
            { value: "static", label: "Default" },
            { value: "smooth", label: "Smooth" },
            { value: "uniform", label: "Everything" },
          ]}
          onChange={(name) => {
            if (name === "custom") return;
            setPreset(name);
            const weights = GEN_PRESETS[name]();
            for (const k of ["t", "px", "py"] as const) weights[k] = 0;
            updateGen({ ...gen, weights });
          }}
        />
        <p className="hint">Smooth leaves out the hard-edged functions (mod, sign, floor, step). Everything uses them as often as the rest.</p>
      </details>
    </div>
  );
}
