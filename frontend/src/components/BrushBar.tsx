// The brush's settings, along the top of the canvas while the brush tool is on. The brush paints
// the selected layer's mask (hide or reveal), or, on image and paint layers, their own pixels.
import { selectedLayer, useApp } from "../state/store";
import { Segmented, Slider, Toggle } from "./controls";

export function BrushBar() {
  const tool = useApp((s) => s.tool);
  const brush = useApp((s) => s.brush);
  const setBrush = useApp((s) => s.setBrush);
  const layer = useApp(selectedLayer);
  const maskView = useApp((s) => s.maskView);
  const setMaskView = useApp((s) => s.setMaskView);
  if (tool !== "brush") return null;
  if (!layer) {
    return (
      <div className="brush-bar">
        <span className="brush-what">Select a layer to paint on.</span>
      </div>
    );
  }
  const on = layer.kind === "cppn" ? "mask" : brush.on;
  return (
    <div className="brush-bar">
      {layer.kind === "image" ? (
        <Segmented
          value={on}
          options={[
            { value: "layer", label: "Pixels" },
            { value: "mask", label: "Mask" },
          ]}
          onChange={(next) => setBrush({ on: next, erase: next === "mask" })}
        />
      ) : (
        <span className="brush-what" title="A CPPN layer has no pixels of its own to paint, so the brush works on its mask: hide parts of it, or bring them back.">
          Mask of {layer.name}
        </span>
      )}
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
      {(layer.mask || maskView === layer.id) && (
        <span title="Show the mask itself on the canvas: white is where the layer shows. Alt-click the mask icon in the layer list does the same.">
          <Toggle label="Show mask" checked={maskView === layer.id} onChange={(show) => setMaskView(show ? layer.id : null)} />
        </span>
      )}
    </div>
  );
}
