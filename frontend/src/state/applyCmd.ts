// Optimistic application of a command to the local document, so edits show before the engine answers.
// Commands whose result only the engine knows (new ids, seeds, weights) are left for its reply.
import { DEFAULT_TRAIN, type Command, type Doc, type Layer } from "../protocol";
import { applyTextCmd } from "../text/model";

function mapLayer(doc: Doc, id: string, fn: (layer: Layer) => Layer): Doc {
  let hit = false;
  const layers = doc.layers.map((layer) => {
    if (layer.id !== id) return layer;
    hit = true;
    return fn(layer);
  });
  return hit ? { ...doc, layers } : doc;
}

export function applyLocal(doc: Doc, cmd: Command): Doc {
  switch (cmd.op) {
    case "set_layer": {
      const { transform, ...rest } = cmd.props;
      return mapLayer(doc, cmd.id, (layer) => ({
        ...layer,
        ...rest,
        ...(layer.kind === "text" && rest.name !== undefined && { named: true }), // renamed: the name stops following the text
        transform: transform ? { ...layer.transform, ...transform } : layer.transform,
      }));
    }
    case "set_train":
      return mapLayer(doc, cmd.id, (l) => (l.kind === "cppn" ? { ...l, train: { ...(l.train ?? DEFAULT_TRAIN), ...cmd.props } } : l));
    case "set_net":
      return mapLayer(doc, cmd.id, (layer) => (layer.kind === "cppn" ? { ...layer, net: { ...layer.net, ...cmd.props } } : layer));
    case "set_z":
      return mapLayer(doc, cmd.id, (layer) => (layer.kind === "cppn" ? { ...layer, z: cmd.z } : layer));
    case "set_mask_props": {
      const { transform, ...rest } = cmd.props;
      return mapLayer(doc, cmd.id, (layer) =>
        layer.mask
          ? { ...layer, mask: { ...layer.mask, ...rest, transform: transform ? { ...layer.mask.transform, ...transform } : layer.mask.transform } }
          : layer,
      );
    }
    case "set_mask":
      return cmd.mask === null ? mapLayer(doc, cmd.id, (layer) => ({ ...layer, mask: null })) : doc;
    case "remove_layer":
      return { ...doc, layers: doc.layers.filter((layer) => layer.id !== cmd.id) };
    case "move_layer": {
      const from = doc.layers.findIndex((layer) => layer.id === cmd.id);
      if (from < 0 || cmd.index < 0 || cmd.index >= doc.layers.length) return doc;
      const layers = doc.layers.slice();
      const [moved] = layers.splice(from, 1);
      layers.splice(cmd.index, 0, moved);
      return { ...doc, layers };
    }
    case "set_effect":
      return mapLayer(doc, cmd.id, (layer) => ({
        ...layer,
        effects: layer.effects.map((e) =>
          e.id !== cmd.effect ? e : { ...e, enabled: cmd.props.enabled ?? e.enabled, params: cmd.props.params ? { ...e.params, ...cmd.props.params } : e.params },
        ),
      }));
    case "move_effect":
      return mapLayer(doc, cmd.id, (layer) => {
        const effect = layer.effects.find((e) => e.id === cmd.effect);
        if (!effect || cmd.to < 0 || cmd.to >= layer.effects.length) return layer;
        const effects = layer.effects.filter((e) => e !== effect);
        effects.splice(cmd.to, 0, effect);
        return { ...layer, effects };
      });
    case "remove_effect":
      return mapLayer(doc, cmd.id, (layer) => ({ ...layer, effects: layer.effects.filter((e) => e.id !== cmd.effect) }));
    case "add_text":
    case "set_text":
      return applyTextCmd(doc, cmd);
    case "set_canvas":
      return { ...doc, canvas: { ...doc.canvas, ...cmd.props } };
    default:
      return doc;
  }
}
