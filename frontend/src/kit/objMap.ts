// What the objective map wires together: each goal to the channels of the layer it trains, or to
// its weights for a weight anchor. Kept apart from the drawing so it can be tested.
import type { Objective } from "../protocol";
import { trainedChannels } from "../channels";

export type MapChannel = "r" | "g" | "b" | "a" | "w";

export function mapChannels(o: Pick<Objective, "kind" | "channels">, hasAlpha: boolean): MapChannel[] {
  if (o.kind === "anchor") return ["w"];
  if (o.kind !== "image") return ["r", "g", "b"];
  return [...trainedChannels(o.channels, hasAlpha)] as MapChannel[];
}

/** A wire's thickness from the goal's weight: thicker for heavier, slowly. */
export function wireWidth(weight: number): number {
  return 1 + 1.5 * Math.log10(1 + Math.max(0, weight) * 10);
}
