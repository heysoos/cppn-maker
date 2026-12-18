// The Type tool on the canvas: click for point text, drag for a paragraph box, click into text to
// edit it; the caret, the selection and the box's handles while typing. Keys go to a hidden text
// field, so the app's shortcuts stay out of the way.
import { useEffect, useRef, useState } from "react";
import type { Affine, TextLayer } from "../protocol";
import { apply, invert } from "../gl/affine";
import { layerBox, type Box } from "../transformBox";
import { redo, undo } from "../actions";
import { newGestureId, useApp } from "../state/store";
import { describe as describeTarget, isTextEntry } from "../input/keys";
import { caret, caretPoint, highlights, hit, lineAt, ordered, replace, selected, wordAt, type Selection } from "./editing";
import { fontState, loadFontList, metricsOf, readyFace, resolveFace, useFonts } from "./fonts";
import { boxFromDrag, docToText, textExtent, textToScreen, unitOf } from "./geometry";
import { textKey } from "./keys";
import { layoutText, type Layout } from "./layout";
import { isText } from "./model";
import { commitText, editingLayer, editText, setText, startText, typeText, useTextEdit } from "./session";

/** A text layer's layout, once its face's measurements are here (null until then). */
function layoutOf(layer: TextLayer, dpi: number): Layout | null {
  const list = fontState().list;
  if (!list) {
    void loadFontList();
    return null;
  }
  const { face } = resolveFace(list, layer.font, layer.style);
  if (!face) return null;
  const m = metricsOf(face.id);
  if (!m) {
    void readyFace(face.id);
    return null;
  }
  return layoutText(layer, m, dpi);
}

export function useTextLayout(layer: TextLayer | null): Layout | null {
  useFonts(); // drawn again when a face arrives
  const dpi = useApp((s) => s.doc?.canvas.dpi ?? 72);
  return layer ? layoutOf(layer, dpi) : null;
}

/** The transform box of a text layer: around its text (or its paragraph box). */
export function textBox(layer: TextLayer, ready: () => void): Box | null {
  const doc = useApp.getState().doc;
  if (!doc) return null;
  const lay = layoutOf(layer, doc.canvas.dpi);
  if (!lay) {
    void loadFontList().then(ready);
    return null;
  }
  const reach = layer.stroke_position === "center" ? layer.stroke_width / 2 : layer.stroke_position === "outside" ? layer.stroke_width : 0;
  const [x0, y0, x1, y1] = lay.bounds;
  const pad = layer.box ? 0 : reach;
  return layerBox(layer.transform, doc.canvas.width_px / doc.canvas.height_px, textExtent([x0 - pad, y0 - pad, Math.max(x1, x0 + 1) + pad, y1 + pad], unitOf(doc.canvas)));
}

/** The topmost shown text layer with text (or its box) under a document point, and the place hit. */
function textAt(x: number, y: number, slack: number): { layer: TextLayer; lay: Layout; place: number } | null {
  const doc = useApp.getState().doc;
  if (!doc) return null;
  for (const layer of [...doc.layers].reverse()) {
    if (!isText(layer) || !layer.visible || layer.target) continue;
    const lay = layoutOf(layer, doc.canvas.dpi);
    if (!lay) continue;
    const unit = unitOf(doc.canvas);
    const [tx, ty] = apply(docToText(layer.transform, unit), x, y);
    const s = (slack * unit) / layer.transform.scale;
    const [x0, y0, x1, y1] = lay.bounds;
    if (tx >= x0 - s && tx <= x1 + s && ty >= y0 - s && ty <= y1 + s) return { layer, lay, place: hit(lay, tx, ty) };
  }
  return null;
}

const HANDLE_PX = 8; // as the transform box
const CLICK_PX = 4;

type Drag =
  | { kind: "new"; from: [number, number]; to: [number, number]; sx: number; sy: number }
  | { kind: "select"; anchor: number; lay: Layout; word: boolean }
  | { kind: "box"; handle: number; start: [number, number]; box: [number, number]; transform: TextLayer["transform"]; gesture: string };

export function TextOverlay() {
  const tool = useApp((s) => s.tool);
  const doc = useApp((s) => s.doc);
  const viewport = useApp((s) => s.viewport);
  const viewSize = useApp((s) => s.viewSize);
  const editing = useTextEdit((s) => s.editing);
  const editLayer = doc?.layers.find((l) => l.id === editing?.id);
  const layer = isText(editLayer) ? editLayer : null;
  const lay = useTextLayout(layer);
  const input = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<[[number, number], [number, number]] | null>(null);
  const space = useRef(false);
  const composing = useRef(false);
  const active = tool === "text" || !!editing;

  // the layer being edited may go away (undo, delete): the edit ends with it
  useEffect(() => {
    if (editing && doc && !layer) useTextEdit.setState({ editing: null });
  }, [editing, doc, layer]);
  // a new edit takes the keyboard
  useEffect(() => {
    if (editing) input.current?.focus({ preventScroll: true });
  }, [editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // another tool ends the edit (but not one picked by a double-click into the text)
  useEffect(() => {
    if (tool !== "text" && tool !== "move") commitText();
  }, [tool]);

  useEffect(() => {
    // keys pressed while the edit is on but focus sits on some other control (after using the
    // character bar) still go to the text, never to the canvas's shortcuts
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && !useTextEdit.getState().editing) space.current = e.type === "keydown";
      if (e.type !== "keydown" || !useTextEdit.getState().editing) return;
      const focused = describeTarget(e.target);
      if ((focused && isTextEntry(focused)) || (e.target as HTMLElement | null)?.closest?.("[role=dialog]")) return;
      const field = input.current;
      if (!field) return;
      e.stopPropagation();
      field.focus({ preventScroll: true });
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey) onKeyDown(e);
    };
    const onBlur = () => (space.current = false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("blur", onBlur);
    };
  });

  // double-click text with the move tool (or the Type tool) to edit it
  useEffect(() => {
    const wrap = root.current?.parentElement;
    if (!wrap) return;
    const onDouble = (e: MouseEvent) => {
      const state = useApp.getState();
      if (state.tool !== "move" || useTextEdit.getState().editing) return;
      const [x, y] = toDoc(e);
      const found = textAt(x, y, 6 / state.viewport.zoom);
      if (found) editText(found.layer, caret(found.place));
    };
    wrap.addEventListener("dblclick", onDouble);
    return () => wrap.removeEventListener("dblclick", onDouble);
  }, []);

  const toDoc = (e: { clientX: number; clientY: number }): [number, number] => {
    const rect = root.current!.getBoundingClientRect();
    const { viewport: v } = useApp.getState();
    return [v.cx + (e.clientX - rect.left - rect.width / 2) / v.zoom, v.cy + (e.clientY - rect.top - rect.height / 2) / v.zoom];
  };
  const unit = doc ? unitOf(doc.canvas) : 1;
  const screen: Affine | null = layer ? textToScreen(layer.transform, unit, viewport, viewSize) : null;

  /** The paragraph box's handles on screen: corners, then edge middles (top, right, bottom, left). */
  const boxHandles = (): [number, number][] => {
    if (!layer?.box || !screen) return [];
    const [w, h] = layer.box;
    const pts: [number, number][] = [[0, 0], [w, 0], [w, h], [0, h], [w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]];
    return pts.map(([x, y]) => apply(screen, x, y));
  };

  function onKeyDown(e: KeyboardEvent | React.KeyboardEvent) {
    const ed = useTextEdit.getState().editing;
    const current = editingLayer();
    if (!ed || !current || composing.current) return;
    const l = layoutOf(current, useApp.getState().doc!.canvas.dpi);
    if (!l) return;
    const result = textKey(e.key, { shift: e.shiftKey, mod: e.ctrlKey || e.metaKey }, current.text, ed.sel, l, ed.goalX);
    if (!result) return;
    e.preventDefault();
    if ("end" in result) {
      commitText();
      if (result.end === "undo") undo();
      if (result.end === "redo") redo();
      return;
    }
    if (result.text !== current.text) typeText(result.text, result.sel);
    useTextEdit.getState().setSel(result.sel, result.goalX);
  }

  const insert = (typed: string) => {
    const ed = useTextEdit.getState().editing;
    const current = editingLayer();
    if (!ed || !current || !typed) return;
    const done = replace(current.text, ed.sel, typed);
    typeText(done.text, done.sel);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || space.current || e.button !== 0) return; // the canvas pans
    e.stopPropagation();
    e.preventDefault();
    const state = useApp.getState();
    const [x, y] = toDoc(e);
    const slack = 6 / state.viewport.zoom;
    root.current!.setPointerCapture(e.pointerId);
    const ed = useTextEdit.getState().editing;
    if (ed && layer && lay) {
      // a handle of the paragraph box resizes it
      const rect = root.current!.getBoundingClientRect();
      const grabbed = boxHandles().findIndex(([hx, hy]) => Math.hypot(e.clientX - rect.left - hx, e.clientY - rect.top - hy) <= HANDLE_PX + 3);
      if (grabbed >= 0 && layer.box) {
        drag.current = { kind: "box", handle: grabbed, start: [x, y], box: layer.box, transform: layer.transform, gesture: newGestureId() };
        return;
      }
      const [tx, ty] = apply(docToText(layer.transform, unit), x, y);
      const s = (slack * unit) / layer.transform.scale;
      const [x0, y0, x1, y1] = lay.bounds;
      if (tx >= x0 - s && tx <= x1 + s && ty >= y0 - s && ty <= y1 + s) {
        input.current?.focus({ preventScroll: true });
        const place = hit(lay, tx, ty);
        let sel: Selection = e.shiftKey ? { anchor: ed.sel.anchor, focus: place } : caret(place);
        if (e.detail === 2) sel = wordAt(layer.text, place);
        if (e.detail >= 3) sel = lineAt(lay, place);
        useTextEdit.getState().setSel(sel);
        drag.current = { kind: "select", anchor: sel.anchor, lay, word: e.detail === 2 };
        return;
      }
      commitText(); // a click outside the text ends the edit
      drag.current = null;
      return;
    }
    if (state.tool !== "text") return;
    const found = textAt(x, y, slack);
    if (found) {
      editText(found.layer, caret(found.place));
      drag.current = { kind: "select", anchor: found.place, lay: found.lay, word: false };
      return;
    }
    drag.current = { kind: "new", from: [x, y], to: [x, y], sx: e.clientX, sy: e.clientY };
    setDraft([[x, y], [x, y]]);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = toDoc(e);
    if (d.kind === "new") {
      d.to = [x, y];
      setDraft([d.from, d.to]);
    } else if (d.kind === "select") {
      const current = editingLayer();
      if (!current) return;
      const [tx, ty] = apply(docToText(current.transform, unit), x, y);
      const place = hit(d.lay, tx, ty);
      if (d.word) {
        const a = wordAt(current.text, d.anchor);
        const b = wordAt(current.text, place);
        useTextEdit.getState().setSel(place >= d.anchor ? { anchor: Math.min(a.anchor, b.anchor), focus: Math.max(a.focus, b.focus) } : { anchor: Math.max(a.focus, b.focus), focus: Math.min(a.anchor, b.anchor) });
      } else useTextEdit.getState().setSel({ anchor: d.anchor, focus: place });
    } else if (d.kind === "box" && layer) {
      // the box's corner or edge follows the pointer, in the layer's own frame
      const toText = docToText(d.transform, unit);
      const [sx, sy] = apply(toText, ...d.start);
      const [cx, cy] = apply(toText, x, y);
      const [dx, dy] = [cx - sx, cy - sy];
      const h = d.handle;
      const left = h === 0 || h === 3 || h === 7;
      const right = h === 1 || h === 2 || h === 5;
      const top = h === 0 || h === 1 || h === 4;
      const bottom = h === 2 || h === 3 || h === 6;
      const min = 4;
      const w = Math.max(min, d.box[0] + (right ? dx : left ? -dx : 0));
      const hgt = Math.max(min, d.box[1] + (bottom ? dy : top ? -dy : 0));
      const shiftX = left ? d.box[0] - w : 0;
      const shiftY = top ? d.box[1] - hgt : 0;
      const ed = useTextEdit.getState().editing!;
      setText(layer.id, { box: [w, hgt] });
      if (shiftX || shiftY) {
        const fromText = invert(toText);
        const [nx, ny] = apply(fromText, shiftX, shiftY);
        useApp.getState().sendCmd({ op: "set_layer", id: layer.id, props: { transform: { tx: nx, ty: ny } } }, ed.gesture);
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (root.current?.hasPointerCapture(e.pointerId)) root.current.releasePointerCapture(e.pointerId);
    if (!d || d.kind !== "new") return;
    setDraft(null);
    const state = useApp.getState();
    if (!state.doc) return;
    const u = unitOf(state.doc.canvas);
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < CLICK_PX) startText({ tx: d.from[0], ty: d.from[1], rotation: 0, scale: 1 }, null);
    else {
      const made = boxFromDrag(d.from, d.to, u);
      startText(made.transform, made.box);
    }
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  };

  if (!doc) return null;
  const toScreen = (x: number, y: number) => [(x - viewport.cx) * viewport.zoom + viewSize.width / 2, (y - viewport.cy) * viewport.zoom + viewSize.height / 2];
  const marks = editing && layer && lay && screen ? <EditMarks layer={layer} lay={lay} sel={editing.sel} screen={screen} handles={boxHandles()} /> : null;
  const caretAt = editing && lay && screen ? apply(screen, caretPoint(lay, editing.sel.focus).x, caretPoint(lay, editing.sel.focus).y) : null;

  return (
    <div
      ref={root}
      className="text-overlay"
      data-active={active || undefined}
      data-editing={editing ? true : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {draft &&
        (() => {
          const [a, b] = [toScreen(...draft[0]), toScreen(...draft[1])];
          return (
            <svg className="text-marks">
              <rect className="text-draft" x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(b[0] - a[0])} height={Math.abs(b[1] - a[1])} />
            </svg>
          );
        })()}
      {marks}
      {editing && (
        <textarea
          ref={input}
          className="text-input"
          aria-label="Type"
          spellCheck={false}
          autoComplete="off"
          style={caretAt ? { left: caretAt[0], top: caretAt[1] } : undefined}
          onKeyDown={(e) => {
            e.stopPropagation();
            onKeyDown(e);
          }}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={(e) => {
            composing.current = false;
            insert(e.currentTarget.value);
            e.currentTarget.value = "";
          }}
          onInput={(e) => {
            if (composing.current) return;
            insert(e.currentTarget.value);
            e.currentTarget.value = "";
          }}
          onCopy={(e) => {
            const current = editingLayer();
            if (!current) return;
            e.preventDefault();
            e.clipboardData.setData("text/plain", selected(current.text, useTextEdit.getState().editing!.sel));
          }}
          onCut={(e) => {
            const current = editingLayer();
            const ed = useTextEdit.getState().editing;
            if (!current || !ed) return;
            e.preventDefault();
            e.clipboardData.setData("text/plain", selected(current.text, ed.sel));
            const done = replace(current.text, ed.sel, "");
            typeText(done.text, done.sel);
          }}
          onPaste={(e) => {
            e.preventDefault();
            insert(e.clipboardData.getData("text/plain"));
          }}
        />
      )}
    </div>
  );
}

/** The caret (blinking), the selection, and the paragraph box with its handles. */
function EditMarks({ layer, lay, sel, screen, handles }: { layer: TextLayer; lay: Layout; sel: Selection; screen: Affine; handles: [number, number][] }) {
  const matrix = `matrix(${screen.join(",")})`;
  const at = caretPoint(lay, sel.focus);
  const [a, b] = ordered(sel);
  // the caret restarts its blink whenever it moves
  const blink = `${sel.anchor}-${sel.focus}-${layer.text.length}`;
  return (
    <svg className="text-marks">
      <g transform={matrix}>
        {layer.box && <rect className="text-box" x={0} y={0} width={layer.box[0]} height={layer.box[1]} vectorEffect="non-scaling-stroke" />}
        {highlights(lay, sel).map(([x0, x1, y], i) => (
          <rect key={i} className="text-selection" x={Math.min(x0, x1)} y={y - lay.ascent} width={Math.max(Math.abs(x1 - x0), 0.5)} height={lay.ascent + lay.descent} />
        ))}
        {a === b && <line key={blink} className="text-caret" x1={at.x} y1={at.y - lay.ascent} x2={at.x} y2={at.y + lay.descent} vectorEffect="non-scaling-stroke" />}
      </g>
      {handles.map(([x, y], i) => (
        <rect key={i} className="text-handle" x={x - HANDLE_PX / 2} y={y - HANDLE_PX / 2} width={HANDLE_PX} height={HANDLE_PX} />
      ))}
    </svg>
  );
}
