// The Network tab's settings. Help texts are shown in the help bar after the label, so they do
// not repeat it.
import { DEFAULT_NET, type NetworkSpec } from "../protocol";
import { amount, choice, flag } from "./spec";

export const NETWORK = {
  zoom: amount({ label: "Input scale", help: "How far the input coordinates reach. Higher shows more of the pattern, in smaller repeats.", min: 0.05, max: 40, log: true, suffix: "×", default: DEFAULT_NET.coord_scale }),
  z_scale: amount({ label: "Strength", help: "How strongly the latent values push the picture. 0 switches the latent off.", min: 0, max: 6, default: DEFAULT_NET.z_scale }),
  first_omega0: amount({ label: "First ω₀", help: "How fast the first layer's sines wiggle. Higher gives finer detail. Starts the network again.", min: 1, max: 300, log: true, digits: 1, rebuilds: true, default: DEFAULT_NET.first_omega0 }),
  hidden_omega0: amount({ label: "Hidden ω₀", help: "How fast the later layers' sines wiggle. Starts the network again.", min: 1, max: 100, log: true, digits: 1, rebuilds: true, default: DEFAULT_NET.hidden_omega0 }),
  fourier: flag({ label: "Fourier features", help: "Feeds sine waves of the inputs in first, for finer detail. Starts the network again.", default: false, rebuilds: true }),
  fourier_scale: amount({ label: "Feature scale", help: "How fine the Fourier waves get. Starts the network again.", min: 0.1, max: 20, log: true, rebuilds: true, default: DEFAULT_NET.fourier_scale }),
  fourier_dim: amount({ label: "Feature count", help: "How many Fourier waves are fed in. Starts the network again.", min: 4, max: 512, step: 1, digits: 0, log: true, rebuilds: true, default: DEFAULT_NET.fourier_dim }),
  z_dim: amount({ label: "Dimensions", help: "How many latent values there are. Starts the network again.", min: 1, max: 64, step: 1, digits: 0, rebuilds: true, default: DEFAULT_NET.z_dim }),
  width: amount({ label: "Units", help: "Units in this layer: taller in the diagram. Drag to change, Shift for fine, right-click to reset. Starts the network again.", min: 1, max: 64, step: 1, digits: 0, rebuilds: true, default: 16 }),
  gain: amount({ label: "Image", help: "How strongly this image's brightness feeds in. Negative turns it over.", min: -5, max: 5, default: 1 }),
  latent: amount({ label: "z", help: "One latent value. Changing it morphs the picture without changing its character.", min: -3, max: 3, default: 0 }),
  activation: choice<NetworkSpec["activation"]>({
    label: "Activation family",
    help: "Tanh gives soft shapes; Sine (SIREN) gives fine repeating detail. Starts the network again.",
    look: "tiles",
    rebuilds: true,
    default: "tanh",
    options: [
      { value: "tanh", label: "Tanh" },
      { value: "sine", label: "Sine (SIREN)" },
    ],
  }),
  output: choice<NetworkSpec["output"]>({
    label: "Output",
    help: "What the last layer's values become. Starts the network again.",
    look: "tiles",
    rebuilds: true,
    default: "rgb",
    options: [
      { value: "rgb", label: "RGB", help: "Three outputs: red, green and blue." },
      { value: "hsv", label: "HSV", help: "Hue, saturation and value: colours wrap around the wheel." },
      { value: "mono", label: "Gradient", help: "One output through a colour gradient you choose." },
      { value: "rgba", label: "RGBA", help: "Colour plus transparency. Needed to train a fade or a cut-out." },
    ],
  }),
};
