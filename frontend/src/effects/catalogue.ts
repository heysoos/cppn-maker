// An effect's settings, as the engine describes them, turned into the UI's setting specs.
import type { EffectParam, EffectSpec } from "../protocol";
import { amount, choice, flag, type SettingSpec } from "../settings/spec";

function settingFor(p: EffectParam): SettingSpec | null {
  switch (p.kind) {
    case "amount":
      return amount({ label: p.label, help: p.help, min: p.min ?? 0, max: p.max ?? 1, default: p.default as number });
    case "choice":
      return choice({ label: p.label, help: p.help, default: p.default as string, options: p.choices.map((c) => ({ value: c, label: c })) });
    case "flag":
      return flag({ label: p.label, help: p.help, default: p.default as boolean });
    default:
      return null; // colour and point settings get their own controls
  }
}

/** The effect's amount, choice and flag settings in order; colours and points are drawn by their own controls. */
export function settingsFor(spec: EffectSpec): SettingSpec[] {
  return spec.params.flatMap((p) => settingFor(p) ?? []);
}
