// One image input on one line: its picture, what it is made from, how it is read, its gain.
import { chooseImage } from "../net/socket";
import type { CPPNLayer, ImageChannels, ImageInput } from "../protocol";
import { useApp } from "../state/store";
import { imageSourceOptions } from "../layers/imageInputs";
import { helpAttrs } from "../kit/help";
import { IconButton, NumberField, Segmented, Select } from "./controls";
import { TrashIcon } from "./icons";
import { Thumb } from "./LayersPanel";

export function ImageInputRow({ layer, index, onChange, onChannels, onRemove }: {
  layer: CPPNLayer;
  index: number;
  /** A change that keeps the network's shape. */
  onChange: (input: ImageInput, gesture?: string) => void;
  /** A new channel mode: the network is fed a different number of inputs, so it starts again. */
  onChannels: (channels: ImageChannels) => void;
  onRemove: () => void;
}) {
  const layers = useApp((s) => s.doc!.layers);
  const input = layer.net.image_inputs[index];
  const source = layers.find((l) => l.id === input.layer);
  const pick = async (value: string) => {
    if (value === "image") return;
    if (value === "pick") {
      const asset = await chooseImage();
      if (asset) onChange({ ...input, asset: asset.id, layer: "" });
    } else onChange({ ...input, asset: "", layer: value });
  };
  return (
    <div className="input-row image-input-row" data-link={`image:${index}`}>
      {input.layer ? (
        source ? <Thumb layer={source} view={`image-input-${layer.id}-${index}`} /> : <span className="input-thumb image-input-thumb" />
      ) : (
        <img className="input-thumb image-input-thumb" src={`/api/assets/${input.asset}/thumb?size=64`} alt="" />
      )}
      <span className="image-input-source" {...helpAttrs("Made from", "An image, or a layer's picture as it looks, kept live.")}>
        <Select value={input.layer || "image"} options={imageSourceOptions(layer.id, layers, input)} onChange={(v) => void pick(v)} />
      </span>
      <span {...helpAttrs("Read as", "How the network reads it. Changing it starts the network again.")}>
      <Segmented
        value={input.channels ?? "grey"}
        options={[
          { value: "grey", label: "Grey", help: "Its brightness: one input." },
          { value: "rgb", label: "RGB", help: "Red, green and blue: three inputs." },
          { value: "rgba", label: "RGBA", help: "Red, green, blue and opacity: four inputs." },
        ]}
        onChange={(channels) => channels !== (input.channels ?? "grey") && onChannels(channels)}
        resetTo="grey"
      />
      </span>
      <span className="image-input-gain" {...helpAttrs("Gain", "How strongly it feeds in. Negative turns it over.")}>
        <NumberField value={input.gain} digits={2} onCommit={(gain) => onChange({ ...input, gain })} resetTo={1} />
      </span>
      <IconButton title="Remove this image input" onClick={onRemove}>
        <TrashIcon />
      </IconButton>
    </div>
  );
}
