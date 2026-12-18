// A setting described as data. The kind decides the control (see kit/Setting.tsx and
// docs/ui-style.md), so a new setting is one entry here and looks like every other of its kind.

/** One choice the user can pick. A swatch or a picture is shown instead of, or beside, the label. */
export type ChoiceOption<T extends string | number = string> = {
  value: T;
  label: string;
  help?: string;
  /** A CSS background: a plain colour or a gradient, drawn as a small square. */
  swatch?: string;
  /** A CSS background or an image URL, drawn as a small picture. */
  picture?: string;
  /** A line icon (effects/icons.tsx) drawn beside the label. */
  glyph?: string;
};

/** A number in a range: drawn as a meter row (drag, right-click resets). */
export type AmountSpec = {
  kind: "amount";
  label: string;
  help: string;
  min: number;
  max: number;
  default: number;
  log?: boolean;
  step?: number;
  digits?: number;
  suffix?: string;
  /** Shown in these units; e.g. 100 turns 0..1 into a percentage. */
  displayScale?: number;
  /** Changing it rebuilds the network: only sent when the drag ends. */
  rebuilds?: boolean;
  /** A CSS background drawn along the bottom of the row: what each value looks like. */
  strip?: string;
  /** An icon beside the row (effects/icons.tsx). */
  icon?: string;
};

/** One of a few values: chips (short labels or colours) or tiles (pictures). */
export type ChoiceSpec<T extends string | number = string> = {
  kind: "choice";
  label: string;
  help: string;
  default: T;
  options: readonly ChoiceOption<T>[];
  look?: "chips" | "tiles";
  rebuilds?: boolean;
  /** An icon beside the row (effects/icons.tsx). */
  icon?: string;
};

/** On or off: a check. */
export type FlagSpec = { kind: "flag"; label: string; help: string; default: boolean; rebuilds?: boolean; icon?: string };

export type SettingSpec = AmountSpec | ChoiceSpec<string> | ChoiceSpec<number> | FlagSpec;

/** What is wrong with a spec, in words; empty when it is fine. */
export function problems(spec: SettingSpec): string[] {
  const out: string[] = [];
  if (!spec.label.trim()) out.push("no label");
  if (spec.help.trim().length < 10) out.push("no help text");
  if (spec.rebuilds && /network again/i.test(spec.help)) out.push("help repeats the keys line's ⟲ (starts the network again)");
  if (spec.kind === "amount") {
    if (!(spec.min < spec.max)) out.push("its range is empty");
    if (spec.default < spec.min || spec.default > spec.max) out.push("default outside its range");
    if (spec.log && spec.min <= 0) out.push("a log scale needs a minimum above 0");
    if (/\bstrip\b/i.test(spec.help) && !spec.strip) out.push("help promises a strip it does not have");
  } else if (spec.kind === "choice") {
    if (spec.options.length < 2) out.push("fewer than two options");
    if (!spec.options.some((o) => o.value === spec.default)) out.push("default is not one of its options");
  }
  return out;
}

/** Spec helpers that keep the registries short. */
export const amount = (s: Omit<AmountSpec, "kind">): AmountSpec => ({ kind: "amount", ...s });
export const flag = (s: Omit<FlagSpec, "kind">): FlagSpec => ({ kind: "flag", ...s });
export const choice = <T extends string | number>(s: Omit<ChoiceSpec<T>, "kind">): ChoiceSpec<T> => ({ kind: "choice", ...s });
