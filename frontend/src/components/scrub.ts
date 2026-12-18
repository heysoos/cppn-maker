// How far a drag along a meter row moves its value: the whole range in ROW_PX of sideways travel
// (or the meter's own travel), a FINE part of that with Shift.
export const ROW_PX = 240;
export const FINE = 0.12;

/** The meter's position (0..1) after a drag of dx pixels from p0. */
export function scrubPos(p0: number, dx: number, fine: boolean, travel = ROW_PX): number {
  return Math.min(1, Math.max(0, p0 + (dx / travel) * (fine ? FINE : 1)));
}
