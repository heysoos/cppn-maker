// Properties every layer has: its name, where it sits, and its mask. Colour is in the Effects tab.
import { applyMask } from "../actions";
import { chooseImage } from "../net/socket";
import type { Command, Layer, Transform } from "../protocol";
import { LAYER } from "../settings/layer";
import { useApp } from "../state/store";
import { helpAttrs, Setting } from "../kit";
import { Button, Section, Select } from "./controls";
import { maskSource, maskSources } from "../layers/maskSources";

type LayerProps = Extract<Command, { op: "set_layer" }>["props"];
type MaskProps = Extract<Command, { op: "set_mask_props" }>["props"];

export function LayerTab({ layer }: { layer: Layer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const set = (props: LayerProps, gesture?: string) =>
    sendCmd({ op: "set_layer", id: layer.id, props }, gesture);
  const t = layer.transform;
  const moved = t.tx !== 0 || t.ty !== 0 || t.rotation !== 0 || t.scale !== 1;

  const importMask = async () => {
    const asset = await chooseImage();
    if (asset)
      sendCmd({
        op: "set_mask",
        id: layer.id,
        mask: { asset: asset.id, channel: asset.hasAlpha ? "alpha" : "luma" },
      });
  };
  const layers = useApp((s) => s.doc?.layers ?? []);
  const mask = layer.mask;
  const fromLayer = !!mask?.layer;
  const source = maskSource(layer);
  const pickSource = (value: string) => {
    if (value === "") sendCmd({ op: "set_mask", id: layer.id, mask: null });
    else if (value === "image") void importMask();
    else sendCmd({ op: "set_mask", id: layer.id, mask: { layer: value, channel: mask?.channel ?? "luma", invert: mask?.invert ?? false } });
  };
  const sources = maskSources(layer, layers);
  const setMask = (props: MaskProps, gesture?: string) =>
    sendCmd({ op: "set_mask_props", id: layer.id, props }, gesture);

  return (
    <>
      <div className="layer-name-field-wrap" {...helpAttrs("Name", "The layer's name. Press Enter to keep it.")}>
        <input
          key={`${layer.id}:${layer.name}`}
          className="text layer-name-field"
          aria-label="Layer name"
          defaultValue={layer.name}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              (e.target as HTMLInputElement).value = layer.name;
              (e.target as HTMLInputElement).blur();
            }
            e.stopPropagation();
          }}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name && name !== layer.name) set({ name });
            else e.target.value = layer.name;
          }}
        />
      </div>

      <Section
        title="Position"
        actions={
          moved && (
            <Button
              onClick={() =>
                set({ transform: { tx: 0, ty: 0, rotation: 0, scale: 1 } })
              }
              title="Put the layer back where it started"
            >
              Reset
            </Button>
          )
        }
      >
        <TransformGrid
          transform={t}
          onChange={(transform, g) => set({ transform }, g)}
        />
      </Section>

      <Section
        title="Mask"
        help="Chooses where this layer shows: an image, another layer as it looks (live), or this layer's own picture."
      >
        <div {...helpAttrs("Source", "None, an image, or a layer's picture kept live: a CPPN layer's mask follows its network.")}>
          <Select label="Source" value={source} options={sources} onChange={pickSource} />
        </div>
        {mask ? (
          <>
            <Setting
              spec={LAYER.mask_channel}
              value={mask.channel}
              onChange={(channel) => setMask({ channel })}
            />
            <Setting
              spec={LAYER.mask_invert}
              value={mask.invert}
              onChange={(invert) => setMask({ invert })}
            />
            {!fromLayer && (
              <>
                <Setting
                  spec={LAYER.mask_linked}
                  value={mask.linked}
                  onChange={(linked) => setMask({ linked })}
                />
                <TransformGrid
                  transform={mask.transform}
                  onChange={(transform, g) => setMask({ transform }, g)}
                />
                <Button onClick={importMask}>Replace image</Button>
              </>
            )}
            <Button
              onClick={() => applyMask(layer.id)}
              help="Bakes the mask into the layer's pixels and removes it. It looks the same; a CPPN layer becomes an image you can paint."
            >
              Apply mask
            </Button>
          </>
        ) : null}
      </Section>
    </>
  );
}

function TransformGrid({
  transform: t,
  onChange,
}: {
  transform: Transform;
  onChange: (patch: Partial<Transform>, gesture?: string) => void;
}) {
  return (
    <div className="kit-grid-2">
      <Setting
        spec={LAYER.tx}
        value={t.tx}
        onChange={(tx, g) => onChange({ tx }, g)}
      />
      <Setting
        spec={LAYER.ty}
        value={t.ty}
        onChange={(ty, g) => onChange({ ty }, g)}
      />
      <Setting
        spec={LAYER.rotation}
        value={t.rotation}
        onChange={(rotation, g) => onChange({ rotation }, g)}
      />
      <Setting
        spec={LAYER.scale}
        value={t.scale}
        onChange={(scale, g) => onChange({ scale }, g)}
      />
    </div>
  );
}
