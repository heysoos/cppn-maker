// Point text into paragraph text and back, from the Type section or the layer's right-click menu.
import type { TextLayer } from "../protocol";
import { newGestureId, useApp } from "../state/store";
import { caret, lengthOf } from "./editing";
import { unitOf } from "./geometry";
import { noteTextChange } from "./preview";
import { useTextEdit } from "./session";
import { toParagraph, toPoint } from "./shape";
import { layoutOf } from "./TextOverlay";

export const convertLabel = (layer: TextLayer) => (layer.box ? "Convert to point text" : "Convert to paragraph text");
export const convertHelp = (layer: TextLayer) =>
  layer.box ? "Each line the box makes becomes a line of its own; hidden lines come back. Nothing moves." : "Puts the text in a box just big enough for it: it wraps when the box is made narrower. Nothing moves.";

/** Turn a text layer into the other kind, the picture staying where it is: one undo step (or part of the edit). */
export function convertText(layer: TextLayer): void {
  const app = useApp.getState();
  if (!app.doc) return;
  const lay = layoutOf(layer, app.doc.canvas.dpi);
  if (!lay) return;
  const out = layer.box ? toPoint(layer, lay, unitOf(app.doc.canvas)) : toParagraph(layer, lay, unitOf(app.doc.canvas));
  const editing = useTextEdit.getState().editing;
  const gesture = editing?.id === layer.id ? editing.gesture : newGestureId();
  app.sendCmd({ op: "set_text", id: layer.id, props: out.props }, gesture);
  noteTextChange(layer.id, useApp.getState().lastSeq);
  app.sendCmd({ op: "set_layer", id: layer.id, props: { transform: out.transform } }, gesture);
  // trimmed spaces may leave the caret past the end
  if (editing?.id === layer.id && out.props.text !== undefined) {
    const n = lengthOf(out.props.text);
    if (editing.sel.anchor > n || editing.sel.focus > n) useTextEdit.getState().setSel(caret(Math.min(editing.sel.focus, n)));
  }
}
