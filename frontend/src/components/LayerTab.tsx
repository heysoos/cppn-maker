// Properties every layer has: where it sits, how its colours are adjusted, and its mask.
import { chooseImage } from "../net/socket";
import type { Command, Layer } from "../protocol";
import { useApp } from "../state/store";
import { Button, NumberField, Section, Segmented, Slider, Toggle } from "./controls";
import { FillSection } from "./FillSection";

type LayerProps = Extract<Command, { op: "set_layer" }>["props"];
type MaskProps = Extract<Command, { op: "set_mask_props" }>["props"];

const DEG = 180 / Math.PI;

export function LayerTab({ layer }: { layer: Layer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const set = (props: LayerProps, gesture?: string) => sendCmd({ op: "set_layer", id: layer.id, props }, gesture);
  const t = layer.transform;
  const a = layer.adjust;
  const moved = t.tx !== 0 || t.ty !== 0 || t.rotation !== 0 || t.scale !== 1;
  const adjusted = a.invert || a.exposure !== 0 || a.contrast !== 0 || a.saturation !== 0 || a.hue !== 0;

  const importMask = async () => {
    const asset = await chooseImage();
    if (asset) sendCmd({ op: "set_mask", id: layer.id, mask: { asset: asset.id, channel: asset.hasAlpha ? "alpha" : "luma" } });
  };
  const setMask = (props: MaskProps) => sendCmd({ op: "set_mask_props", id: layer.id, props });

  return (
    <>
      {layer.kind === "fill" && <FillSection layer={layer} />}
      <Section
        title="Position"
        actions={
          moved && (
            <Button onClick={() => set({ transform: { tx: 0, ty: 0, rotation: 0, scale: 1 } })} title="Put the layer back where it started">
              Reset
            </Button>
          )
        }
      >
        <div className="grid-2">
          <NumberField label="X" value={t.tx} digits={3} resetTo={0} onCommit={(tx) => set({ transform: { tx } })} />
          <NumberField label="Y" value={t.ty} digits={3} resetTo={0} onCommit={(ty) => set({ transform: { ty } })} />
          <NumberField label="Rotation" value={t.rotation * DEG} digits={1} suffix="°" resetTo={0} onCommit={(d) => set({ transform: { rotation: d / DEG } })} />
          <NumberField label="Scale" value={t.scale * 100} digits={1} suffix="%" resetTo={100} onCommit={(s) => set({ transform: { scale: s / 100 } })} />
        </div>
        <p className="hint">Drag on the canvas with the move, rotate and scale tools. The canvas is 2 units tall, centred on 0.</p>
      </Section>

      <Section
        title="Colour"
        actions={
          adjusted && (
            <Button onClick={() => set({ adjust: { exposure: 0, contrast: 0, saturation: 0, hue: 0, invert: false } })} title="Clear all colour adjustments">
              Reset
            </Button>
          )
        }
      >
        <Slider label="Exposure" resetTo={0} value={a.exposure} min={-3} max={3} suffix=" st" onChange={(exposure, g) => set({ adjust: { exposure } }, g)} />
        <Slider label="Contrast" resetTo={0} value={a.contrast} min={-1} max={1} onChange={(contrast, g) => set({ adjust: { contrast } }, g)} />
        <Slider label="Saturation" resetTo={0} value={a.saturation} min={-1} max={1} onChange={(saturation, g) => set({ adjust: { saturation } }, g)} />
        <Slider label="Hue" resetTo={0} value={a.hue} min={-180} max={180} digits={0} suffix="°" onChange={(hue, g) => set({ adjust: { hue } }, g)} />
        <Toggle label="Invert" resetTo={false} checked={a.invert} onChange={(invert) => set({ adjust: { invert } })} />
      </Section>

      <Section
        title="Mask"
        actions={
          layer.mask ? (
            <Button onClick={() => sendCmd({ op: "set_mask", id: layer.id, mask: null })}>Remove</Button>
          ) : (
            <Button onClick={importMask}>Import mask</Button>
          )
        }
      >
        {layer.mask ? (
          <>
            <Segmented
              label="Read from"
              value={layer.mask.channel}
              options={[
                { value: "alpha", label: "Transparency" },
                { value: "luma", label: "Brightness" },
              ]}
              onChange={(channel) => setMask({ channel })}
            />
            <Toggle label="Invert" checked={layer.mask.invert} onChange={(invert) => setMask({ invert })} />
            <Toggle label="Move with the layer" checked={layer.mask.linked} onChange={(linked) => setMask({ linked })} />
            <div className="grid-2">
              <NumberField label="X" value={layer.mask.transform.tx} digits={3} onCommit={(tx) => setMask({ transform: { tx } })} />
              <NumberField label="Y" value={layer.mask.transform.ty} digits={3} onCommit={(ty) => setMask({ transform: { ty } })} />
              <NumberField label="Rotation" value={layer.mask.transform.rotation * DEG} digits={1} suffix="°" onCommit={(d) => setMask({ transform: { rotation: d / DEG } })} />
              <NumberField label="Scale" value={layer.mask.transform.scale * 100} digits={1} suffix="%" onCommit={(s) => setMask({ transform: { scale: s / 100 } })} />
            </div>
            <Button onClick={importMask}>Replace image</Button>
          </>
        ) : (
          <p className="hint">Import a greyscale image, or a PNG or TIFF with transparency, to choose where this layer shows. A mask the size of the canvas lines up exactly.</p>
        )}
      </Section>
    </>
  );
}
