// Which of a layer's outputs an image objective trains. An objective stores them as letters of
// "rgba"; the empty string means all the layer has, so adding transparency to a layer later
// brings it into the objectives it already had.

const ALL = "rgba";

function available(hasAlpha: boolean): string {
  return hasAlpha ? ALL : "rgb";
}

/** The outputs an objective trains on this layer, in r, g, b, a order. */
export function trainedChannels(channels: string, hasAlpha: boolean): string {
  const has = available(hasAlpha);
  return [...has].filter((c) => !channels || channels.includes(c)).join("");
}

/** Switch one output on or off. The last one stays on: an objective that trains nothing is an objective to remove. */
export function toggleChannel(channels: string, channel: string, hasAlpha: boolean): string {
  const has = available(hasAlpha);
  const now = trainedChannels(channels, hasAlpha);
  const next = [...has].filter((c) => (c === channel ? !now.includes(c) : now.includes(c))).join("");
  if (!next) return channels;
  return next === has ? "" : next;
}

/** The Trains chips: each output in its own colour; transparency dimmed on a layer without it. */
export function channelChoices(hasAlpha: boolean): { value: string; label: string; swatch: string; help: string; dim?: boolean }[] {
  const names: [string, string][] = [["r", "Red"], ["g", "Green"], ["b", "Blue"], ["a", "Transparency"]];
  return names.map(([c, name]) => ({
    value: c,
    label: c.toUpperCase(),
    swatch: `var(--c-chan-${c})`,
    help: c === "a" && !hasAlpha ? "This layer has no transparency. Set its output to RGBA in the Network tab (that starts its network again)." : `Train the ${name.toLowerCase()} output toward this goal. Right-click: all of them.`,
    ...(c === "a" && !hasAlpha ? { dim: true } : {}),
  }));
}
