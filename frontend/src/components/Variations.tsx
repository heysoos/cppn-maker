// A grid of alternatives for the selected layer: fresh seeds, or nudges of its latent vector.
import { useEffect, useRef, useState } from "react";
import { onFrame, onMessage, send } from "../net/socket";
import type { CPPNLayer } from "../protocol";
import { useApp } from "../state/store";
import { Button } from "./controls";

const COUNT = 9;
const SIZE = 96;
let variationReq = 2_000_000;

type Item = { seed: number; z: number[] };

export function Variations({ layer }: { layer: CPPNLayer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const [mode, setMode] = useState<"seed" | "z">("seed");
  const [items, setItems] = useState<Item[]>([]);
  const [round, setRound] = useState(0);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const key = useApp((s) => s.renderKeys[layer.id]);
  const appliedKey = useRef<string | null>(null);

  useEffect(() => {
    // Picking a variation changes the layer; do not throw the grid away for that.
    if (appliedKey.current !== null && mode === "seed") {
      appliedKey.current = null;
      return;
    }
    const req = ++variationReq;
    const offMessage = onMessage((message) => {
      if (message.type === "variations" && message.req === req) setItems(message.items);
    });
    const offFrame = onFrame("variation", (frame) => {
      const canvas = canvases.current[frame.header.index ?? -1];
      if (frame.header.req !== req || !canvas) return;
      canvas.width = frame.header.width;
      canvas.height = frame.header.height;
      canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(frame.pixels), frame.header.width, frame.header.height), 0, 0);
    });
    send({ type: "variations", layer: layer.id, mode, count: COUNT, size: SIZE, req });
    return () => {
      offMessage();
      offFrame();
    };
  }, [layer.id, mode, round, mode === "z" ? key : null]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (item: Item | undefined) => {
    if (!item) return;
    appliedKey.current = key;
    if (mode === "seed") sendCmd({ op: "reseed", id: layer.id, seed: item.seed });
    else sendCmd({ op: "set_z", id: layer.id, z: item.z });
  };

  return (
    <div className="variations">
      <div className="row">
        <div className="segmented" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "seed"} onClick={() => setMode("seed")}>
            New seeds
          </button>
          <button type="button" role="tab" aria-selected={mode === "z"} onClick={() => setMode("z")}>
            Nearby
          </button>
        </div>
        <Button onClick={() => setRound((r) => r + 1)} title="Show nine more">
          More
        </Button>
      </div>
      <div className="variation-grid">
        {Array.from({ length: COUNT }, (_, i) => (
          <button type="button" key={i} className="variation" onClick={() => choose(items[i])} title={mode === "seed" ? "Use this seed" : "Move the latent here"}>
            <canvas
              ref={(el) => {
                canvases.current[i] = el;
              }}
            />
          </button>
        ))}
      </div>
      <p className="hint">{mode === "seed" ? "Each tile is the same network started from a different seed." : "Each tile nudges this layer's latent vector a little. Pick one and the grid moves on from there."}</p>
    </div>
  );
}
