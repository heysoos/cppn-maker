// What the rest of the UI needs to know about the training run, beyond the Train tab.
import type { TrainStatus } from "./protocol";

type Run = Pick<TrainStatus, "layer" | "status"> | null;

/** Whether this layer is the one being trained right now, and if so whether the run is going or paused. */
export function trainingMark(run: Run, layerId: string): "running" | "paused" | null {
  if (!run || run.layer !== layerId) return null;
  return run.status === "running" || run.status === "paused" ? run.status : null;
}

/** Whether there is a run to stop. */
export function liveRun(run: Run): boolean {
  return !!run && (run.status === "running" || run.status === "paused");
}
