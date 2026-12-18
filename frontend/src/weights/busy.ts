// A start-weights tile that was clicked shows it is working until the canvas has the layer drawn
// the new way: the first picture, even a coarse one, with the layer's newest key.

export type Busy = { layer: string; since: string | undefined };

/** Whether this picture ends the wait: the busy layer's, with its newest key, which is not the key it had when clicked. */
export const redrawn = (busy: Busy, header: { layer: string; key?: string }, key: string | undefined): boolean =>
  header.layer === busy.layer && header.key !== undefined && header.key === key && key !== busy.since;
