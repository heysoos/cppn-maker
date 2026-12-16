// Where the parts of the network diagram go: input pills on the left, one bar per hidden layer
// (taller for more units), the output on the right. Each part carries the link that its setting
// below the diagram also has.

/** `images`: how many grey image inputs, or one entry per pill (a colour image has one per channel). */
export type NetShape = { inputs: string[]; images: number | { index: number; tag: string }[]; zDim: number; widths: number[]; width: number; height: number };
export type Pill = { key: string; link: string; kind: "input" | "image" | "z"; index: number; tag: string; y: number };
export type Bar = { link: string; index: number; units: number; x: number; top: number; h: number };

export const PILL_W = 88;
export const OUT_X_FROM_RIGHT = 36;

export function netGeometry(n: NetShape): { pills: Pill[]; layers: Bar[]; mid: number } {
  const images = typeof n.images === "number" ? Array.from({ length: n.images }, (_, index) => ({ index, tag: "" })) : n.images;
  const pills: Pill[] = [
    ...n.inputs.map((_, i) => ({ key: `input:${i}`, link: `input:${i}`, kind: "input" as const, index: i, tag: "", y: 0 })),
    ...images.map(({ index, tag }) => ({ key: `image:${index}:${tag}`, link: `image:${index}`, kind: "image" as const, index, tag, y: 0 })),
    { key: "z", link: "z", kind: "z" as const, index: 0, tag: "", y: 0 },
  ];
  const mid = (n.height - 22) / 2;
  // pills use the whole height, 12 px clear of each edge
  const step = Math.min(27, (n.height - 24) / Math.max(1, pills.length - 1));
  pills.forEach((p, k) => (p.y = n.height / 2 - (step * (pills.length - 1)) / 2 + k * step));
  const L = n.widths.length;
  const xa = PILL_W + 40;
  const xb = n.width - OUT_X_FROM_RIGHT - 48;
  const maxH = n.height - 70;
  const layers = n.widths.map((units, i) => {
    const x = L === 1 ? (xa + xb) / 2 : xa + (i * (xb - xa)) / (L - 1);
    const h = 14 + (maxH - 14) * Math.sqrt(Math.min(units, 64) / 64);
    return { link: `layer:${i}`, index: i, units, x, top: mid - h / 2, h };
  });
  return { pills, layers, mid };
}
