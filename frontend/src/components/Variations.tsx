// A grid of alternatives for the selected layer: fresh seeds, or nudges of its latent vector.
import { useEffect, useRef, useState } from "react";
import { onFrame, onMessage, send } from "../net/socket";
import type { CPPNLayer } from "../protocol";
import { drawOwnLook, lookKey, rawPicture, type RawPicture } from "../render/ownLook";
import { useApp } from "../state/store";
import { Button, Segmented, Slider } from "./controls";
import { helpAttrs } from "../kit";

const COUNT = 9;
const SIZE = 96;
const DEFAULT_SCALE = 0.35;
let variationReq = 2_000_000;

type Item = { seed: number; z: number[] };

export function Variations({ layer, mayRestart }: { layer: CPPNLayer; mayRestart: () => Promise<boolean> }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const [mode, setMode] = useState<"seed" | "z">("seed");
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [items, setItems] = useState<Item[]>([]);
  const [round, setRound] = useState(0);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const raws = useRef<(RawPicture | undefined)[]>([]);
  const current = useRef(layer);
  current.current = layer;
  const look = lookKey(layer);
  const catalogue = useApp((s) => s.effectCatalogue);
  const key = useApp((s) => s.renderKeys[layer.id]);

  // Seeds: the grid stays put when one is picked. Nearby: it moves on from wherever the layer now is.
  useEffect(() => {
    const req = ++variationReq;
    raws.current = [];
    const offMessage = onMessage((message) => {
      if (message.type === "variations" && message.req === req) setItems(message.items.filter((item) => item !== null));
    });
    const offFrame = onFrame("variation", (frame) => {
      const index = frame.header.index ?? -1;
      if (frame.header.req !== req || index < 0) return;
      raws.current[index] = rawPicture(frame);
      drawOwnLook(canvases.current[index], raws.current[index], current.current); // a tile shows what choosing it gives
    });
    send({ type: "variations", layer: layer.id, mode, count: COUNT, size: SIZE, req, scale });
    return () => {
      offMessage();
      offFrame();
    };
  }, [layer.id, mode, round, scale, mode === "z" ? key : null]); // eslint-disable-line react-hooks/exhaustive-deps

  // the layer's colour settings or effects changed: the tiles follow, as the canvas does
  useEffect(() => raws.current.forEach((raw, i) => drawOwnLook(canvases.current[i], raw, layer)), [look, catalogue]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (item: Item | undefined) => {
    if (!item) return;
    if (mode === "z") return sendCmd({ op: "set_z", id: layer.id, z: item.z });
    if (await mayRestart()) sendCmd({ op: "reseed", id: layer.id, seed: item.seed });
  };

  return (
    <div className="variations">
      <div className="row">
        <Segmented
          value={mode}
          options={[
            { value: "seed", label: "New seeds" },
            { value: "z", label: "Nearby" },
          ]}
          onChange={setMode}
        />
        <Button onClick={() => setRound((r) => r + 1)} title="Show nine more">
          More
        </Button>
      </div>
      {mode === "z" && <Slider label="How far" value={scale} min={0.02} max={3} log commitOnRelease resetTo={DEFAULT_SCALE} onChange={setScale} />}
      <div className="variation-grid" {...helpAttrs("Variations", mode === "seed" ? "Each tile is the same network started from a different seed." : "Each tile nudges the latent vector; picking one moves the grid on. How far sets the nudge.")}>
        {Array.from({ length: COUNT }, (_, i) => (
          <button type="button" key={i} className="variation" onClick={() => void choose(items[i])} title={mode === "seed" ? "Use this seed" : "Move the latent here"}>
            <canvas
              ref={(el) => {
                canvases.current[i] = el;
              }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
