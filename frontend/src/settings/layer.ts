// The Layer tab's settings.
import type { Mask } from "../protocol";
import { amount, choice, flag } from "./spec";

/** The colour channels a curve can edit; "all" applies to every colour channel. */
export const CHANNELS = ["all", "r", "g", "b", "a"] as const;
export type Channel = (typeof CHANNELS)[number];

export const LAYER = {
  exposure: amount({ label: "Exposure", help: "In stops: +1 doubles the light. Same as the left orange dot on the curve.", min: -3, max: 3, suffix: " st", default: 0 }),
  contrast: amount({ label: "Contrast", help: "Steepens the curve around the middle grey. Same as the right orange dot on the curve.", min: -1, max: 1, displayScale: 100, digits: 0, default: 0 }),
  saturation: amount({ label: "Saturation", help: "−100 is grey, 0 unchanged, +100 more vivid. Same as the distance from the wheel's centre.", min: -1, max: 1, displayScale: 100, digits: 0, default: 0 }),
  hue: amount({ label: "Hue", help: "Turns every colour around the wheel. The strip shows what red becomes.", min: -180, max: 180, digits: 0, suffix: "°", default: 0 }),
  invert: flag({ label: "Invert", help: "Turns the colours over: light becomes dark.", default: false }),
  channel: choice<Channel>({
    label: "Channel",
    help: "Which curve the points and the two sliders below edit. All applies to every colour channel; A edits transparency.",
    default: "all",
    options: [
      { value: "all", label: "All", swatch: "linear-gradient(90deg, var(--c-chan-r) 0 25%, var(--c-chan-g) 25% 50%, var(--c-chan-b) 50% 75%, var(--c-chan-a) 75%)" },
      { value: "r", label: "R", swatch: "var(--c-chan-r)" },
      { value: "g", label: "G", swatch: "var(--c-chan-g)" },
      { value: "b", label: "B", swatch: "var(--c-chan-b)" },
      { value: "a", label: "A", swatch: "var(--c-chan-a)" },
    ],
  }),
  mask_channel: choice<Mask["channel"]>({
    label: "Read from",
    help: "Which part of the mask image decides where the layer shows.",
    default: "alpha",
    options: [
      { value: "alpha", label: "Transparency" },
      { value: "luma", label: "Brightness" },
    ],
  }),
  mask_invert: flag({ label: "Invert", help: "Shows the layer where the mask is dark instead of light.", default: false }),
  mask_linked: flag({ label: "Move with the layer", help: "Moving, turning or scaling the layer takes the mask along.", default: true }),
};
