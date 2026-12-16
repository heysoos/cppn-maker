/**
 * The part of a run a step chart shows. `null` is the whole run. A view is a span of steps and
 * where it ends; `end: null` keeps it at the latest step, so it follows a run that is going on.
 */
export type ChartView = { span: number; end: number | null } | null;

/** The closest the chart goes: this many steps across. */
export const MIN_SPAN = 10;

/** The steps shown, x0 to x1, for a run from `first` to `last`. */
export function shownSteps(view: ChartView, first: number, last: number): { x0: number; x1: number; follow: boolean } {
  const whole = Math.max(last - first, 1);
  if (!view || view.span >= whole) return { x0: first, x1: first + whole, follow: true };
  const end = view.end === null ? last : Math.min(Math.max(view.end, first + view.span), last);
  return { x0: end - view.span, x1: end, follow: end >= last };
}

function settle(span: number, end: number, first: number, last: number): ChartView {
  const whole = Math.max(last - first, 1);
  if (span >= whole) return null;
  const e = Math.min(Math.max(end, first + span), last);
  return { span, end: e >= last ? null : e };
}

/** Zoom by `factor` (below 1 is closer) keeping the step `at` where it is on the chart. */
export function zoomView(view: ChartView, first: number, last: number, at: number, factor: number): ChartView {
  const { x0, x1 } = shownSteps(view, first, last);
  const span = Math.max(MIN_SPAN, Math.min((x1 - x0) * factor, Math.max(last - first, 1)));
  const t = x1 > x0 ? (at - x0) / (x1 - x0) : 1;
  return settle(span, at + (1 - t) * span, first, last);
}

/** Slide a zoomed view by `steps` (negative: earlier). The whole run does not move. */
export function panView(view: ChartView, first: number, last: number, steps: number): ChartView {
  if (!view) return null;
  const { x1 } = shownSteps(view, first, last);
  return settle(view.span, x1 + steps, first, last);
}

/** A plain wheel scrolls the panel the chart sits in; Ctrl (Cmd on a Mac) with the wheel zooms the chart. */
export function wheelZooms(e: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return e.ctrlKey || e.metaKey;
}

/** The loss chart's height in CSS pixels at the top of the Train tab, and the least it shrinks to. */
export const CHART_FULL = 176;
export const CHART_LEAST = 64;

/** How tall the loss chart is once the Train tab has scrolled `scrolled` pixels: it gives up the
 * height scrolled away until it reaches CHART_LEAST, then stays pinned at that. */
export function pinnedHeight(scrolled: number): number {
  return Math.round(Math.min(CHART_FULL, Math.max(CHART_LEAST, CHART_FULL - Math.max(0, scrolled))));
}
