// The marquee's and the fill tool's settings, along the top of the canvas while either is the tool.
import { brushTarget } from "../layers/kinds";
import { helpAttrs } from "../kit/help";
import { selectedLayer, useApp } from "../state/store";
import { DEFAULT_FILL, type FillMode } from "../state/selection";
import { Colours, LockedBar, PixelsOrMask } from "./BrushBar";
import { Segmented, Slider } from "./controls";

function Deselect() {
  const selection = useApp((s) => s.selection);
  const setSelection = useApp((s) => s.setSelection);
  if (!selection) return <span className="brush-what">Nothing selected: tools work on all of the layer.</span>;
  return (
    <button type="button" className="button" onClick={() => setSelection(null)} {...helpAttrs("Deselect", "Drops the selection: tools work on all of the layer again.", "Ctrl+D · Esc")}>
      Deselect
    </button>
  );
}

export function MarqueeBar() {
  const tool = useApp((s) => s.tool);
  const shape = useApp((s) => s.marqueeShape);
  const setShape = useApp((s) => s.setMarqueeShape);
  if (tool !== "marquee") return null;
  return (
    <div className="brush-bar">
      <Segmented
        value={shape}
        options={[
          { value: "rect", label: "Rectangle" },
          { value: "ellipse", label: "Ellipse" },
        ]}
        onChange={setShape}
        help="The shape a drag selects. The brush, fill and Delete stay inside it."
      />
      <Deselect />
    </div>
  );
}

const MODE_HELP: Record<FillMode, string> = {
  colour: "One colour, over all of the layer or the selection.",
  linear: "Drag a line: the colour fades into the second along it.",
  radial: "Drag from a centre: the colour fades into the second around it.",
};

export function FillBar() {
  const tool = useApp((s) => s.tool);
  const brush = useApp((s) => s.brush);
  const setBrush = useApp((s) => s.setBrush);
  const fill = useApp((s) => s.fill);
  const setFill = useApp((s) => s.setFill);
  const layer = useApp(selectedLayer);
  if (tool !== "fill") return null;
  if (!layer) {
    return (
      <div className="brush-bar">
        <span className="brush-what">Select a layer to fill.</span>
      </div>
    );
  }
  const pick = <PixelsOrMask brush={brush} setBrush={setBrush} />;
  const target = brushTarget(layer, brush.on);
  if (target === "locked") return <LockedBar layer={layer} pick={pick} />;
  return (
    <div className="brush-bar">
      {pick}
      <Segmented
        value={fill.mode}
        options={[
          { value: "colour", label: "Colour", help: MODE_HELP.colour },
          { value: "linear", label: "Linear", help: MODE_HELP.linear },
          { value: "radial", label: "Radial", help: MODE_HELP.radial },
        ]}
        onChange={(mode) => setFill({ mode })}
      />
      {target === "mask" ? (
        <Segmented
          value={brush.erase ? "erase" : "paint"}
          options={[
            { value: "erase", label: "Hide" },
            { value: "paint", label: "Reveal" },
          ]}
          onChange={(mode) => setBrush({ erase: mode === "erase" })}
          help="Hide fills the mask so the layer goes; Reveal brings it back. A gradient fades from one to the other."
        />
      ) : (
        <Colours brush={brush} setBrush={setBrush} help="The colour fill lays down; a gradient starts with it." />
      )}
      <Slider label="Opacity" value={fill.opacity} min={0.01} max={1} displayScale={100} digits={0} suffix="%" resetTo={DEFAULT_FILL.opacity} help="How much the fill covers what is there." onChange={(v) => setFill({ opacity: v })} />
      <Deselect />
    </div>
  );
}
