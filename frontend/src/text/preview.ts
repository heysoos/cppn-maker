// While a text layer is typed into or its settings change, the canvas shows it drawn here, in the
// page, at once. The engine's picture takes over when it has caught up: until then its frames
// for that layer are kept back (the last one is kept, and shown as soon as it is current).
import type { Frame, TextLayer } from "../protocol";
import type { Compositor } from "../gl/compositor";
import { localAffine } from "../gl/affine";
import { wantedRegion, type View } from "../render/scheduler";
import { useApp } from "../state/store";
import { drawText } from "./draw";
import { fontState, loadFontList, metricsOf, readyFace, resolveFace } from "./fonts";
import { textToRegion, unitOf } from "./geometry";
import { layoutText } from "./layout";
import { isText } from "./model";

type Sink = { compositor: Compositor; invalidate: () => void; view: () => View };
let sink: Sink | null = null;
/** Layers drawn here until the engine catches up: the edit (its seq) the engine must have answered. */
const waiting = new Map<string, number>();
/** The engine's latest frame of each such layer, kept back. */
const held = new Map<string, Frame>();
let editingId: string | null = null;
let serial = 0;
let frameHandle = 0;
let lastDrawn = new Map<string, string>();

/** The canvas registers its compositor here. */
export function attachPreview(next: Sink): () => void {
  sink = next;
  const off = useApp.subscribe((state, previous) => {
    if (state.doc !== previous.doc || state.viewport !== previous.viewport || state.viewSize !== previous.viewSize) schedule();
    if (state.lastAck !== previous.lastAck || state.renderKeys !== previous.renderKeys) release();
  });
  return () => {
    off();
    sink = null;
    held.clear();
    waiting.clear();
  };
}

/** A text layer was changed by an edit numbered `seq`: draw it here until the engine has it. */
export function noteTextChange(id: string, seq: number): void {
  waiting.set(id, seq);
  schedule();
}

/** The layer being typed into, drawn here for as long as the edit lasts. */
export function setPreviewEditing(id: string | null): void {
  if (editingId && editingId !== id) {
    // the engine's picture may be ready already
    if (!waiting.has(editingId)) waiting.set(editingId, useApp.getState().lastSeq);
  }
  editingId = id;
  schedule();
  release();
}

const covered = (id: string) => id === editingId || waiting.has(id);

/** Whether a frame from the engine is kept back (the canvas then does not show it). */
export function holdFrame(frame: Frame): boolean {
  const id = frame.header.layer;
  if (!covered(id) || !current(id, frame)) {
    if (!covered(id)) return false;
    held.set(id, frame);
    return true;
  }
  waiting.delete(id);
  held.delete(id);
  return false;
}

/** Whether a frame from the engine shows the layer as it now is (and it is not being typed into). */
function current(id: string, frame: Frame): boolean {
  if (id === editingId) return false;
  const state = useApp.getState();
  const seq = waiting.get(id) ?? 0;
  return state.lastAck >= seq && frame.header.key === state.renderKeys[id];
}

/** Show any kept-back frame that has become current. */
function release(): void {
  if (!sink) return;
  const doc = useApp.getState().doc;
  for (const [id, frame] of [...held]) {
    if (!doc || !current(id, frame)) continue;
    held.delete(id);
    waiting.delete(id);
    sink.compositor.setLayerFrame(frame, doc);
    sink.invalidate();
  }
}

function schedule(): void {
  if (!frameHandle && typeof requestAnimationFrame !== "undefined") frameHandle = requestAnimationFrame(drawAll);
}

function drawAll(): void {
  frameHandle = 0;
  const doc = useApp.getState().doc;
  if (!sink || !doc) return;
  const drawn = new Map<string, string>();
  for (const layer of doc.layers) {
    if (!isText(layer) || !covered(layer.id)) continue;
    const key = drawOne(layer, doc.canvas);
    if (key) drawn.set(layer.id, key);
  }
  lastDrawn = drawn;
}

/** Draw one text layer for the region on screen. Returns what was drawn, or null if it is not ready. */
function drawOne(layer: TextLayer, canvas: { width_px: number; height_px: number; dpi: number }): string | null {
  const doc = useApp.getState().doc!;
  const view = sink!.view();
  const region = wantedRegion(doc, view);
  const list = fontState().list;
  if (!list) void loadFontList().then(schedule);
  if (!region || !list) return null;
  const { face } = resolveFace(list, layer.font, layer.style);
  if (!face) return null;
  const metrics = metricsOf(face.id);
  if (!metrics || !fontState().loaded.has(face.id)) {
    void readyFace(face.id).then(schedule);
    return null;
  }
  const look = JSON.stringify([layer, region]);
  if (lastDrawn.get(layer.id) === look) return look;
  const lay = layoutText(layer, metrics, canvas.dpi);
  const pixels = drawText(layer, lay, face.id, textToRegion(layer.transform, unitOf(canvas), region), region.width, region.height);
  serial += 1;
  const frame: Frame = {
    header: { kind: "layer", layer: layer.id, req: -1, key: `preview-${serial}`, width: region.width, height: region.height, region, final: false, toLocal: localAffine(layer.transform) },
    pixels,
  };
  sink!.compositor.setLayerFrame(frame, doc);
  sink!.invalidate();
  return look;
}
