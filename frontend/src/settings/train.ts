// Training settings, described once: the Train tab and the gallery draw them from here.
import { flag } from "./spec";

export const TRAIN = {
  mask_aware: flag({
    label: "Train only where the layer's mask shows",
    help: "Weights the error by this layer's mask, so the parts the mask hides are not trained. No effect without a mask. Applies to image objectives only; a target's transparency is always respected.",
    default: false,
  }),
};
