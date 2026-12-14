// Training settings, described once: the Train tab and the gallery draw them from here.
import { amount, choice, flag } from "./spec";

export const TRAIN = {
  lr: amount({
    label: "Learning rate",
    help: "How big a step the network takes each time. Too high and the picture jumps about; too low and it barely moves. Changing it during a run takes effect at once.",
    min: 1e-6,
    max: 1e-1,
    log: true,
    digits: 6,
    default: 1e-3,
  }),
  optimizer: choice({
    label: "Optimiser",
    help: "How each step is taken. Adam adapts the step to every weight and is the usual choice; SGD takes plain steps and needs a higher learning rate.",
    default: "adam",
    options: [
      { value: "adam", label: "Adam" },
      { value: "sgd", label: "SGD" },
    ],
  }),
  lr_decay: amount({
    label: "Decay",
    help: "The learning rate is multiplied by this every so many steps, so training settles. 1 keeps it the same.",
    min: 0.1,
    max: 1,
    default: 1,
  }),
  decay_every: amount({
    label: "Decay every",
    help: "How many steps between each decay of the learning rate.",
    min: 1,
    max: 100000,
    log: true,
    digits: 0,
    suffix: " steps",
    default: 1000,
  }),
  grad_norm: flag({
    label: "Normalise gradients",
    help: "Scales every step to the same size, so a loss that is suddenly large cannot throw the network far.",
    default: false,
  }),
  freeze_readout: flag({
    label: "Keep the colour layer fixed",
    help: "Trains every layer of the network except the last, which turns its features into colours. The palette stays while the shapes change.",
    default: false,
  }),
  resolution: choice<number>({
    label: "Resolution",
    help: "How many pixels across each training step looks at. Higher learns finer detail and takes longer per step.",
    default: 256,
    options: [64, 128, 256, 384, 512].map((v) => ({ value: v, label: String(v) })),
  }),
  sampling: choice({
    label: "Look at",
    help: "Which places a training step compares with the target. Whole canvas is an even grid over everything. Target area fits that grid to the part of the canvas the targets cover, so the same pixels see it more closely. Scattered draws new points every step, so the layer learns the target between the grid's pixels too.",
    default: "grid",
    options: [
      { value: "grid", label: "Whole canvas", help: "An even grid over the whole canvas, the same every step." },
      { value: "area", label: "Target area", help: "The same grid, fitted to the part of the canvas the image goals cover. A goal that trains transparency everywhere keeps the whole canvas." },
      { value: "scatter", label: "Scattered", help: "New points every step, only where the image goals ask for something, each compared with the target at its own place. Goals that compare whole pictures (structure, style, spectrum, layout) keep the grid." },
    ],
  }),
  emphasis: amount({
    label: "Emphasis on detail",
    help: "Where the scattered points go. 0 spreads them evenly over the target; higher sends more of them to its edges and textures and fewer to its flat parts, which are then matched less exactly.",
    min: 0,
    max: 1,
    default: 0.5,
  }),
  // stored as `points`, where 0 means "as many as the even grid has": see training.ts
  scatter_points: amount({
    label: "Points per step",
    help: "How many scattered points each step compares. Fewer makes steps faster and the loss noisier; more does the opposite. The slider ends at what fits in your video memory with this network. Right-click for as many as the even grid has.",
    min: 1000,
    max: 4194304,
    log: true,
    digits: 0,
    default: 65536,
  }),
  z_noise: amount({
    label: "Latent noise",
    help: "Shakes the latent inputs a little each step, so the picture holds up when you move the latent sliders later.",
    min: 0,
    max: 1,
    default: 0,
  }),
  coord_noise: amount({
    label: "Position noise",
    help: "Shifts the training pixels by up to this much each step, so the network learns the picture between them too and stays smooth at higher resolutions.",
    min: 0,
    max: 2,
    suffix: " px",
    default: 0,
  }),
  mask_aware: flag({
    label: "Train only where the layer's mask shows",
    help: "Weights the error by this layer's mask, so the parts the mask hides are not trained. No effect without a mask. Applies to image objectives only; a target's transparency is always respected.",
    default: false,
  }),
};
