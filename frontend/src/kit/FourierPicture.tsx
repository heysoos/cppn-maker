// A row of example Fourier waves over the layer's input area: how many there are and how fine they
// get. Each tile is drawn as an alpha mask and filled with the theme's ink, so no colour lives here.
import { useEffect, useMemo, useRef } from "react";
import { fourierWaves, waveAt, type FourierMode, type Wave } from "./fourier";

const SHOWN = 8;
const PX = 40;

/** Draws the sum of `waves` (scaled into -1..1) as an alpha mask filled with the theme's ink. */
function useWaves(waves: Wave[], reach: number, w: number, h: number) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const img = ctx.createImageData(w, h);
    const norm = 1 / Math.sqrt(waves.length || 1);
    const ry = (reach * h) / w;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = ((2 * i) / (w - 1) - 1) * reach;
        const y = ((2 * j) / Math.max(1, h - 1) - 1) * ry;
        const v = Math.max(
          -1,
          Math.min(
            1,
            waves.reduce((sum, wave) => sum + waveAt(wave, x, y), 0) * norm,
          ),
        );
        img.data[(j * w + i) * 4 + 3] = Math.round((v * 0.5 + 0.5) * 255);
      }
    ctx.putImageData(img, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = getComputedStyle(c).color;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
  }, [waves, reach, w, h]);
  return ref;
}

function Tile({ wave, reach }: { wave: Wave; reach: number }) {
  const ref = useWaves([wave], reach, PX, PX);
  return (
    <canvas ref={ref} width={PX} height={PX} className="kit-fourier-tile" />
  );
}

/** A small picture of what a Waves choice feeds in: a few of its waves added together. */
export function WaveMix({
  mode,
  scale,
  seed,
  reach,
}: {
  mode: FourierMode;
  scale: number;
  seed: number;
  reach: number;
}) {
  const waves = useMemo(
    () => fourierWaves(16, scale, seed, 16, mode),
    [mode, scale, seed],
  );
  const ref = useWaves(waves, reach, 48, 20);
  return (
    <canvas
      ref={ref}
      width={48}
      height={20}
      className="kit-fourier-mix"
      aria-hidden
    />
  );
}

export function FourierPicture({
  count,
  scale,
  seed,
  reach,
  mode = "classic",
}: {
  count: number;
  scale: number;
  seed: number;
  reach: number;
  mode?: FourierMode;
}) {
  const waves = useMemo(
    () => fourierWaves(count, scale, seed, SHOWN, mode),
    [count, scale, seed, mode],
  );
  const more = count - waves.length;
  return (
    <div className="kit-fourier" aria-hidden>
      <div className="kit-fourier-tiles">
        {waves.map((w, i) => (
          <Tile key={i} wave={w} reach={reach} />
        ))}
      </div>
      <div className="kit-fourier-note">
        {more > 0 ? `${waves.length} of ${count} waves` : `${count} waves`}
      </div>
    </div>
  );
}
