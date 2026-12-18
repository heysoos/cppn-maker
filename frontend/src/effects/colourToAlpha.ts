// The Colour to alpha chart: how opaque a pixel stays at each distance from the removed colour.

/** The opacity a pixel keeps at distance `d` (largest channel difference, 0..1) from the colour. */
export function alphaAt(d: number, range: number, falloff: number): number {
  if (falloff <= 0) return d >= range ? 1 : 0;
  const x = Math.min(1, Math.max(0, (d - range) / falloff));
  return x * x * (3 - 2 * x);
}

/** A colour `d` away from `hex`: each channel moved by d toward whichever end (0 or 1) is farther. */
export function colourAt(hex: string, d: number): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return Math.round(255 * (v >= 0.5 ? Math.max(0, v - d) : Math.min(1, v + d)));
  }) as [number, number, number];
}
