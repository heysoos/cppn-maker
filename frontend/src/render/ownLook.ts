// A layer's own look: the engine sends a layer's pixels before its colour settings and effects,
// and the canvas adds them when it puts the layers together. Every small picture of a layer (the
// layer list, the Layer and Effects tabs, variation and preset tiles, the effect picker) adds them
// here, in the canvas's order (colour settings, then effects), so none shows the layer differently
// from the canvas, and an edit redraws them at once without asking the engine again.
import { localAffine } from "../gl/affine";
import { adjustActive, adjustPixels } from "../gl/curves";
import { runEffects } from "../effects/offscreen";
import { shortSide } from "../effects/space";
import type { Affine, Effect, Frame, Layer, Region } from "../protocol";
import { useApp } from "../state/store";
import { canvasRect } from "./scheduler";

/** A picture as the engine sent it: RGBA8, straight alpha. `region` and `toLocal` say where on
 *  the canvas it lies and the layer placement it was drawn under (a picture of the whole canvas,
 *  under the layer's own placement, when not given). */
export interface RawPicture {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
  region?: Region;
  toLocal?: Affine;
}

/** What a picture of a layer is drawn with, besides its pixels. */
export type Look = Pick<Layer, "adjust" | "effects" | "effects_on" | "transform">;

export function rawPicture(frame: Frame): RawPicture {
  const { width, height, region, toLocal } = frame.header;
  return { pixels: new Uint8ClampedArray(frame.pixels), width, height, region, toLocal };
}

/** The effects the canvas shows on a layer, in order; only the first `upTo` of them for a picture of one step. */
export function stackFor(layer: Pick<Layer, "effects" | "effects_on">, upTo = Infinity): Effect[] {
  return layer.effects_on ? layer.effects.filter((e) => e.enabled).slice(0, upTo) : [];
}

/** The canvas's short side, which effect sizes are shares of: the document's, or the picture's own when there is none. */
function short(raw: RawPicture): number {
  const doc = useApp.getState().doc;
  return shortSide(doc ? doc.canvas : { width_px: raw.width, height_px: raw.height });
}

function wholeCanvas(raw: RawPicture): Region {
  const doc = useApp.getState().doc;
  const rect = doc ? canvasRect(doc) : { x0: -raw.width / raw.height, y0: -1, x1: raw.width / raw.height, y1: 1 };
  return { ...rect, width: raw.width, height: raw.height };
}

/** The pixels with the layer's colour settings and (the first `upTo` of) its effects, as the canvas shows them. */
export function ownLook(raw: RawPicture, look: Look, upTo?: number): Uint8ClampedArray<ArrayBuffer> {
  const adjusted = adjustActive(look.adjust) ? adjustPixels(raw.pixels, look.adjust) : raw.pixels;
  const stack = stackFor(look, upTo);
  if (!stack.length) return adjusted;
  return runEffects(adjusted, raw.width, raw.height, stack, raw.region ?? wholeCanvas(raw), raw.toLocal ?? localAffine(look.transform), short(raw)) ?? adjusted;
}

/** Draw a layer's picture as the canvas shows it. Nothing happens until both are there. */
export function drawOwnLook(canvas: HTMLCanvasElement | null | undefined, raw: RawPicture | null | undefined, look: Look, upTo?: number): void {
  if (!canvas || !raw) return;
  if (canvas.width !== raw.width) canvas.width = raw.width;
  if (canvas.height !== raw.height) canvas.height = raw.height;
  canvas.getContext("2d")!.putImageData(new ImageData(ownLook(raw, look, upTo), raw.width, raw.height), 0, 0);
}

/** Everything a picture of the layer is drawn with: when it changes, the picture is drawn again. */
export function lookKey(look: Look): string {
  return JSON.stringify([look.adjust, look.effects, look.effects_on, look.transform]);
}
