// The formula palette under the inputs: one row grid with three columns, the inputs, the smooth
// functions (two wide, related ones side by side) and the discrete ones, so every column's top
// and bottom line up.

const SMOOTH: [string, string][] = [
  ['sin', 'cos'],
  ['tanh', 'gauss'],
  ['abs', 'sqrt'],
  ['exp', 'log'],
  ['min', 'max'],
  ['pow', 'length'],
  ['mix', 'smoothstep'],
];
const DISCRETE = ['mod', 'fract', 'floor', 'step', 'sign', 'atan2'];

export type PaletteRow = { input: string | undefined; smooth: [string, string] | undefined; discrete: string | undefined };

export function paletteRows(inputs: string[]): PaletteRow[] {
  const n = Math.max(inputs.length, SMOOTH.length, DISCRETE.length);
  return Array.from({ length: n }, (_, i) => ({ input: inputs[i], smooth: SMOOTH[i], discrete: DISCRETE[i] }));
}
