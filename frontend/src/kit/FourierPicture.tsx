// A row of example Fourier waves over the layer's input area: how many there are and how fine they
// get. Each tile is drawn as an alpha mask and filled with the theme's ink, so no colour lives here.
import { useEffect, useRef } from "react";
import { fourierWaves, waveAt, type Wave } from "./fourier";

const SHOWN = 8;
const PX = 40;

function Tile({ wave, reach }: { wave: Wave; reach: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const img = ctx.createImageData(PX, PX);
    for (let j = 0; j < PX; j++)
      for (let i = 0; i < PX; i++) {
        const v = waveAt(wave, ((2 * i) / (PX - 1) - 1) * reach, ((2 * j) / (PX - 1) - 1) * reach);
        img.data[(j * PX + i) * 4 + 3] = Math.round((v * 0.5 + 0.5) * 255);
      }
    ctx.putImageData(img, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = getComputedStyle(c).color;
    ctx.fillRect(0, 0, PX, PX);
  }, [wave, reach]);
  return <canvas ref={ref} width={PX} height={PX} className="kit-fourier-tile" />;
}

export function FourierPicture({ count, scale, seed, reach }: { count: number; scale: number; seed: number; reach: number }) {
  const waves = fourierWaves(count, scale, seed, SHOWN);
  const more = count - waves.length;
  return (
    <div className="kit-fourier" aria-hidden>
      <div className="kit-fourier-tiles">
        {waves.map((w, i) => (
          <Tile key={i} wave={w} reach={reach} />
        ))}
      </div>
      <div className="kit-fourier-note">{more > 0 ? `${waves.length} of ${count} waves` : `${count} waves`}</div>
    </div>
  );
}
