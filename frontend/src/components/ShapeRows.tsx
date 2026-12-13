// The network as a stack of rows, like the website's layer stack: what goes in, one meter per
// hidden layer (drag to change its width, Alt-click to lock it), what comes out.
import type { CPPNLayer } from "../protocol";
import { MAX_LAYERS, MAX_WIDTH, MIN_WIDTH, paramCount } from "../randomize";
import { useApp } from "../state/store";
import { Slider } from "./controls";
import { InputThumb } from "./InputsEditor";

const OUTPUT_TEXT = { rgb: "red, green, blue", hsv: "hue, saturation, value", mono: "one value through a gradient", rgba: "colour and transparency" } as const;

export function ShapeRows({ layer, onWidths }: { layer: CPPNLayer; onWidths: (widths: number[]) => void }) {
  const canvas = useApp((s) => s.doc!.canvas);
  const net = layer.net;
  const widths = net.widths;
  const nIn = net.inputs.length + net.image_inputs.length;
  const count = paramCount(widths, nIn, net.z_dim, net.output === "mono" ? 1 : net.output === "rgba" ? 4 : 3);
  return (
    <div className="shape">
      <div className="shape-io">
        <span className="shape-ix">in</span>
        <span className="shape-strip">
          {net.inputs.slice(0, 8).map((source, i) => (
            <InputThumb key={i} source={source} aspect={canvas.width_px / canvas.height_px} scale={net.coord_scale} normalize={net.normalize_inputs} size={18} />
          ))}
        </span>
        <span className="shape-note">
          {nIn} input{nIn === 1 ? "" : "s"} and {net.z_dim} latent
        </span>
      </div>
      {widths.map((width, i) => (
        <div className="shape-layer" key={i}>
          <span className="shape-ix">{i + 1}</span>
          <Slider
            label="width"
            value={width}
            min={MIN_WIDTH - 1}
            max={MAX_WIDTH * 2}
            log
            step={1}
            digits={0}
            commitOnRelease
            lockKey={`${layer.id}/w${i}`}
            onChange={(v) => onWidths(widths.map((w, j) => (j === i ? Math.max(1, Math.round(v)) : w)))}
          />
        </div>
      ))}
      <div className="shape-io">
        <span className="shape-ix">out</span>
        <span className="shape-note">{OUTPUT_TEXT[net.output]}</span>
      </div>
      <div className="shape-foot">
        <button type="button" disabled={widths.length <= 1} onClick={() => onWidths(widths.slice(0, -1))}>
          − layer
        </button>
        <button type="button" disabled={widths.length >= MAX_LAYERS * 4} onClick={() => onWidths([...widths, widths[widths.length - 1]])}>
          + layer
        </button>
        <span className="shape-count">{count >= 1000 ? `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k` : count} weights</span>
      </div>
    </div>
  );
}
