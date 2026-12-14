// A layer's own look: the engine sends a layer's pixels before its colour settings, and the canvas
// adds them when it puts the layers together. Every small picture of a layer (the layer list, the
// Train tab, variation and preset tiles) adds them here, so none shows the layer differently from
// the canvas, and a colour edit redraws them at once without asking the engine again.
import { adjustActive, adjustPixels } from "../gl/curves";
import type { ColorAdjust, Frame } from "../protocol";

/** A picture as the engine sent it: RGBA8, straight alpha. */
export interface RawPicture {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

export function rawPicture(frame: Frame): RawPicture {
  return { pixels: new Uint8ClampedArray(frame.pixels), width: frame.header.width, height: frame.header.height };
}

/** The pixels with the layer's colour settings, as the canvas shows them. */
export function ownLook(pixels: Uint8ClampedArray<ArrayBuffer>, adjust: ColorAdjust): Uint8ClampedArray<ArrayBuffer> {
  return adjustActive(adjust) ? adjustPixels(pixels, adjust) : pixels;
}

/** Draw a layer's picture with its colour settings. Nothing happens until both are there. */
export function drawOwnLook(canvas: HTMLCanvasElement | null | undefined, raw: RawPicture | null | undefined, adjust: ColorAdjust): void {
  if (!canvas || !raw) return;
  if (canvas.width !== raw.width) canvas.width = raw.width;
  if (canvas.height !== raw.height) canvas.height = raw.height;
  canvas.getContext("2d")!.putImageData(new ImageData(ownLook(raw.pixels, adjust), raw.width, raw.height), 0, 0);
}
