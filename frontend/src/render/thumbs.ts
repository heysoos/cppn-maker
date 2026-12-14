// Small pictures of one layer, asked of the engine by several views at once: the layer list, the
// Train tab's objective map and the Layer tab's before and after. The engine drops an older request
// when a newer one comes for the same slot, so each view names its own, or one would never be drawn.

let lastReq = 1_000_000; // apart from the canvas's own render requests

export interface ThumbAsk {
  req: number;
  slot: string;
  /** Whether a "thumb" frame answers this request. */
  takes(header: { layer: string; req: number }): boolean;
}

export function thumbAsk(layer: string, view: string): ThumbAsk {
  const req = ++lastReq;
  return { req, slot: view, takes: (h) => h.req === req && h.layer === layer };
}
