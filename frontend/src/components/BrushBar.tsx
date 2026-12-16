// The brush's settings, along the top of the canvas while the brush tool is on. The brush paints
// the selected layer's mask (hide or reveal), or the pixels of a layer of pixels. A live layer
// (CPPN, fill, an imported image) has none until it is rasterized: the bar offers that instead.
import { rasterize } from "../actions";
import { brushTarget } from "../layers/kinds";
import { selectedLayer, useApp } from "../state/store";
import { helpAttrs } from "../kit/help";
import { Segmented, Slider } from "./controls";

export function BrushBar() {
  const tool = useApp((s) => s.tool);
  const brush = useApp((s) => s.brush);
  const setBrush = useApp((s) => s.setBrush);
  const sendCmd = useApp((s) => s.sendCmd);
  const layer = useApp(selectedLayer);
  const maskView = useApp((s) => s.maskView);
  const setMaskView = useApp((s) => s.setMaskView);
  const overlay = useApp((s) => s.maskOverlay);
  const setOverlay = useApp((s) => s.setMaskOverlay);
  if (tool !== "brush") return null;
  if (!layer) {
    return (
      <div className="brush-bar">
        <span className="brush-what">Select a layer to paint on.</span>
      </div>
    );
  }
  const target = brushTarget(layer, brush.on);
  const on = target === "layer" ? "layer" : "mask";
  const pick = (
    <Segmented
      value={brush.on}
      options={[
        { value: "layer", label: "Pixels" },
        { value: "mask", label: "Mask" },
      ]}
      onChange={(next) => setBrush({ on: next, erase: next === "mask" })}
    />
  );
  if (target === "locked") {
    return (
      <div className="brush-bar">
        {pick}
        <span className="brush-what">{layer.name} is live: its pixels come from its settings.</span>
        <button type="button" className="button" onClick={() => rasterize(layer.id)} {...helpAttrs("Rasterize", "Turns this layer into pixels you can paint, looking the same. Its settings go; undo brings them back.")}>
          Rasterize
        </button>
        <button
          type="button"
          className="button"
          onClick={() => {
            sendCmd({ op: "add_paint", above: layer.id });
            setBrush({ on: "layer", erase: false });
          }}
          {...helpAttrs("+ Layer above", "Paints on a new empty layer above this one, which stays as it is.")}
        >
          + Layer above
        </button>
      </div>
    );
  }
  return (
    <div className="brush-bar">
      {pick}
      <Segmented
        value={brush.erase ? "erase" : "paint"}
        options={
          on === "mask"
            ? [
                { value: "erase", label: "Hide" },
                { value: "paint", label: "Reveal" },
              ]
            : [
                { value: "paint", label: "Paint" },
                { value: "erase", label: "Erase" },
              ]
        }
        onChange={(mode) => setBrush({ erase: mode === "erase" })}
      />
      <Slider label="Size" value={brush.size} min={0.005} max={2} log displayScale={50} digits={1} suffix="%" resetTo={0.3} onChange={(size) => setBrush({ size })} />
      <Slider label="Feather" value={brush.feather} min={0} max={1} displayScale={100} digits={0} suffix="%" resetTo={0.5} onChange={(feather) => setBrush({ feather })} />
      <Slider label="Opacity" value={brush.opacity} min={0.01} max={1} displayScale={100} digits={0} suffix="%" resetTo={1} onChange={(opacity) => setBrush({ opacity })} />
      {on === "layer" && !brush.erase && <input type="color" className="brush-colour" value={brush.colour} title="Paint colour" aria-label="Paint colour" onChange={(e) => setBrush({ colour: e.target.value })} />}
      {on === "mask" && (
        <span title="Overlay shows the whole layer with the hidden parts washed in red, so you can see what you are hiding or bringing back. Result shows the picture as it will be. Mask shows the mask alone: white is where the layer shows.">
          <Segmented
            value={maskView === layer.id ? "mask" : overlay ? "overlay" : "result"}
            options={[
              { value: "overlay", label: "Overlay" },
              { value: "result", label: "Result" },
              { value: "mask", label: "Mask" },
            ]}
            onChange={(look) => {
              setMaskView(look === "mask" ? layer.id : null);
              if (look !== "mask") setOverlay(look === "overlay");
            }}
          />
        </span>
      )}
    </div>
  );
}
