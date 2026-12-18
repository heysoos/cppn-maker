import type { TrainEvent, TrainEventKind } from "../protocol";

/** The kinds of change the run's event strip tells apart, in the order a mark lists them. */
export const EVENT_KINDS: Record<TrainEventKind, { name: string; colour: string }> = {
  train: { name: "Training", colour: "var(--c-event-train)" },
  goal: { name: "Goals", colour: "var(--c-event-goal)" },
  network: { name: "Network", colour: "var(--c-event-network)" },
  layer: { name: "Placement", colour: "var(--c-event-layer)" },
  target: { name: "Targets", colour: "var(--c-event-target)" },
  canvas: { name: "Canvas", colour: "var(--c-event-canvas)" },
};
const ORDER = Object.keys(EVENT_KINDS) as TrainEventKind[];

export type EventMark = { x: number; kinds: TrainEventKind[]; events: TrainEvent[] };

/** Events placed on the loss chart's step axis (x0..x1 drawn from left to right), those closer
 * than `gap` pixels gathered into one mark. Steps past either end sit at that end. */
export function eventMarks(events: TrainEvent[], x0: number, x1: number, left: number, right: number, gap = 6): EventMark[] {
  const span = Math.max(x1 - x0, 1);
  const X = (step: number) => left + (Math.min(Math.max(step, x0), x0 + span) - x0) / span * (right - left);
  const marks: EventMark[] = [];
  for (const e of [...events].sort((a, b) => a.step - b.step)) {
    const x = X(e.step);
    const last = marks[marks.length - 1];
    if (last && x - last.x < gap) last.events.push(e);
    else marks.push({ x, kinds: [], events: [e] });
  }
  for (const m of marks) m.kinds = ORDER.filter((k) => m.events.some((e) => e.kind === k));
  return marks;
}

/** What the help bar says over a mark. */
export function markHelp(mark: EventMark): { title: string; text: string } {
  const first = mark.events[0].step;
  const last = mark.events[mark.events.length - 1].step;
  return {
    title: first === last ? `Step ${first}` : `Steps ${first}–${last}`,
    text: mark.events.map((e) => `${e.text}.`).join(" "),
  };
}

/** The steps where the layer's learning rates (train.rates) were changed during the run, for the
 * ticks on the loss chart's step axis. */
export function rateSteps(events: TrainEvent[]): number[] {
  return [...new Set(events.filter((e) => e.key === "train.rates").map((e) => e.step))].sort((a, b) => a - b);
}
