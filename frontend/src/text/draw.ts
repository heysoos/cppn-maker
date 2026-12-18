// Draw a text layer in the page, with the same face and layout the engine draws it with
// (text/render.py), so the picture shown while typing is the one that comes back.
import type { Affine, TextLayer } from "../protocol";
import type { Layout } from "./layout";
import { cssFamily } from "./fonts";

/** "#rrggbb" or "#rrggbbaa" -> css colour without alpha, and the alpha. */
export function splitColour(hex: string): [string, number] {
  const h = hex.replace("#", "");
  return [`#${h.slice(0, 6)}`, h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
}

const blank = (ch: string) => /^\s$/u.test(ch);

function scratch(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d")!;
}

/**
 * Draw `layer` laid out as `lay` with face `faceId` into a width x height RGBA picture; `m` takes
 * text pixels to the picture's pixels. Returns straight-alpha RGBA bytes, as the engine sends.
 */
export function drawText(layer: TextLayer, lay: Layout, faceId: string, m: Affine, width: number, height: number): Uint8Array {
  const f = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; // picture pixels per text pixel
  const turn: [number, number, number, number] = [m[0] / f, m[1] / f, m[2] / f, m[3] / f];
  const squeeze = layer.hscale / layer.vscale;
  const font = `${lay.size * layer.vscale * f}px "${cssFamily(faceId)}"`;
  const glyphs = lay.glyphs.filter((g) => !blank(g.ch));
  const each = (ctx: CanvasRenderingContext2D, draw: (ch: string) => void) => {
    ctx.font = font;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    (ctx as CanvasRenderingContext2D & { fontKerning: string }).fontKerning = "none";
    ctx.lineJoin = "round";
    for (const g of glyphs) {
      // the glyph's origin in the picture, then its own size there (squeezed for horizontal scale)
      const x = m[0] * g.x + m[2] * g.y + m[4];
      const y = m[1] * g.x + m[3] * g.y + m[5];
      ctx.setTransform(turn[0] * squeeze, turn[1] * squeeze, turn[2], turn[3], x, y);
      draw(g.ch);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
  const out = scratch(width, height);
  const [fill, fillAlpha] = splitColour(layer.color);
  const fillShape = (ctx: CanvasRenderingContext2D, colour: string) => {
    ctx.fillStyle = colour;
    each(ctx, (ch) => ctx.fillText(ch, 0, 0));
  };
  const w = layer.stroke_width * f;
  if (w <= 0.02) {
    out.globalAlpha = fillAlpha;
    fillShape(out, fill);
  } else {
    const [stroke, strokeAlpha] = splitColour(layer.stroke_color);
    const band = scratch(width, height);
    band.strokeStyle = stroke;
    band.lineWidth = layer.stroke_position === "center" ? w : 2 * w;
    each(band, (ch) => band.strokeText(ch, 0, 0));
    if (layer.stroke_position === "outside") {
      fillShape(band, stroke); // the band and everything inside it, under the fill
      out.globalAlpha = strokeAlpha;
      out.drawImage(band.canvas, 0, 0);
      out.globalAlpha = fillAlpha;
      fillShape(out, fill);
    } else {
      if (layer.stroke_position === "inside") {
        band.globalCompositeOperation = "destination-in";
        fillShape(band, stroke);
      }
      out.globalAlpha = fillAlpha;
      fillShape(out, fill);
      out.globalAlpha = strokeAlpha;
      out.drawImage(band.canvas, 0, 0);
    }
  }
  return new Uint8Array(out.getImageData(0, 0, width, height).data.buffer);
}
