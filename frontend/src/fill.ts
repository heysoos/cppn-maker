// A fill layer's colours: "#rrggbb", or "#rrggbbaa" when partly see-through.

export type Stop = [number, string];

/** A colour as the colour picker wants it, and how opaque it is (0 to 1). */
export function splitColour(colour: string): { rgb: string; alpha: number } {
  const rgb = colour.slice(0, 7).toLowerCase();
  return { rgb, alpha: colour.length === 9 ? parseInt(colour.slice(7), 16) / 255 : 1 };
}

/** The reverse: the transparency part is left off a fully opaque colour. */
export function joinColour(rgb: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
  return a === 255 ? rgb : rgb + a.toString(16).padStart(2, "0");
}

/** The gradient laid out left to right, as a CSS background. */
export function stopsCss(stops: Stop[]): string {
  const ordered = stops.slice().sort((a, b) => a[0] - b[0]);
  return `linear-gradient(90deg, ${ordered.map(([pos, colour]) => `${colour} ${Math.round(pos * 100)}%`).join(", ")})`;
}
