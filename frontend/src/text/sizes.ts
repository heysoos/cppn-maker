// The type size meter: 1 to 1000 pt on a log scale, with a long travel so a short drag nudges the
// size (about 1% a pixel, a tenth of that with Shift) and a long one still reaches big type.
export const SIZE_RANGE: [number, number] = [1, 1000];
export const SIZE_TRAVEL = 1500;
