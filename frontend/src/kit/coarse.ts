// The Detail setting compares both pictures shrunk to `detail` of the training grid
// (train/losses.py coarsen). These give the same sizes, so its picture blurs exactly as much.

/** The grid a layer trains on: `resolution` along the long side, at least 8 along the short. */
export function trainingGrid(resolution: number, aspect: number): { w: number; h: number } {
  return aspect >= 1 ? { w: resolution, h: Math.max(8, Math.round(resolution / aspect)) } : { w: Math.max(8, Math.round(resolution * aspect)), h: resolution };
}

/** The size both pictures are shrunk to before they are compared. */
export function coarseSize(resolution: number, aspect: number, detail: number): { w: number; h: number } {
  const g = trainingGrid(resolution, aspect);
  return { w: Math.max(2, Math.round(g.w * detail)), h: Math.max(2, Math.round(g.h * detail)) };
}
