// Where a menu opened at the pointer goes so that all of it stays inside the window: down and to
// the right when there is room, otherwise on the other side of the pointer, and never past an edge.
type Size = { width: number; height: number };

const PAD = 6;

export function placeMenu(at: { x: number; y: number }, menu: Size, win: Size): { x: number; y: number } {
  const fit = (start: number, size: number, room: number) => {
    const flipped = start + size > room - PAD ? start - size : start; // no room after the pointer: open before it
    return Math.max(0, Math.min(Math.max(flipped, PAD), room - size - PAD));
  };
  return { x: fit(at.x, menu.width, win.width), y: fit(at.y, menu.height, win.height) };
}
