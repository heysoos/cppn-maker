// Network presets as pictures: each tile is this layer's own seed and latent run through that
// preset's network, so you can see what you would get before choosing. Your saved presets sit
// after the built-in ones.
import { useEffect, useRef, useState } from "react";
import { onFrame, onMessage, send } from "../net/socket";
import type { Command, CPPNLayer, Preset } from "../protocol";
import { useApp } from "../state/store";
import { Button, pretty } from "./controls";

const SIZE = 72;
let presetReq = 3_000_000;

type NetProps = Extract<Command, { op: "set_net" }>["props"];

function matches(preset: Preset, layer: CPPNLayer): boolean {
  return Object.entries(preset.net).every(([key, value]) => JSON.stringify(value) === JSON.stringify((layer.net as Record<string, unknown>)[key]));
}

export function PresetGrid({ layer, onApply }: { layer: CPPNLayer; onApply: (props: NetProps) => void }) {
  const presets = useApp((s) => s.presets);
  const canvases = useRef(new Map<string, HTMLCanvasElement>());
  const [naming, setNaming] = useState<string | null>(null);
  const names = presets.map((p) => p.name).join("\n");

  // Redrawn when the seed or the list changes, not on every edit: the tiles show what choosing one gives.
  useEffect(() => {
    const req = ++presetReq;
    let order: string[] = [];
    const offMessage = onMessage((message) => {
      if (message.type === "variations" && message.req === req) order = message.names ?? [];
    });
    const offFrame = onFrame("variation", (frame) => {
      const canvas = canvases.current.get(order[frame.header.index ?? -1]);
      if (frame.header.req !== req || !canvas) return;
      canvas.width = frame.header.width;
      canvas.height = frame.header.height;
      canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(frame.pixels), frame.header.width, frame.header.height), 0, 0);
    });
    send({ type: "variations", layer: layer.id, mode: "preset", size: SIZE, req });
    return () => {
      offMessage();
      offFrame();
    };
  }, [layer.id, layer.net.seed, names]);

  const save = () => {
    const name = (naming ?? "").trim();
    if (name) send({ type: "preset", action: "save", name, layer: layer.id });
    setNaming(null);
  };

  return (
    <div className="presets">
      <div className="preset-grid">
        {presets.map((preset) => (
          <div className="preset" key={preset.name} data-current={matches(preset, layer) || undefined}>
            <button type="button" className="preset-tile" onClick={() => onApply(preset.net as NetProps)} title={preset.builtin ? `Use the ${pretty(preset.name)} shape` : `Use “${preset.name}”: its shape, inputs, zoom and colour output`}>
              <canvas
                ref={(el) => {
                  if (el) canvases.current.set(preset.name, el);
                  else canvases.current.delete(preset.name);
                }}
              />
              <span>{preset.builtin ? pretty(preset.name) : preset.name}</span>
            </button>
            {!preset.builtin && (
              <button type="button" className="preset-delete" title={`Delete “${preset.name}”`} aria-label={`Delete ${preset.name}`} onClick={() => send({ type: "preset", action: "delete", name: preset.name })}>
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      {naming === null ? (
        <div className="row">
          <Button onClick={() => setNaming("")} title="Keep this network's shape, inputs, zoom and colour output as a preset">
            Save as a preset
          </Button>
        </div>
      ) : (
        <div className="row">
          <input
            className="text"
            autoFocus
            placeholder="Name this preset"
            value={naming}
            maxLength={40}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") setNaming(null);
              e.stopPropagation();
            }}
          />
          <Button kind="primary" onClick={save}>
            Save
          </Button>
        </div>
      )}
    </div>
  );
}
