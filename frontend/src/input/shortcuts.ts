// Keyboard shortcuts. Typing in a field never triggers one.
import { copySelected, deleteSelected, duplicateSelected, newProject, nudgeSelected, openProject, pasteLayers, redo, saveProject, saveProjectAs, undo, useUi } from "../actions";
import { newGestureId, useApp, type Tool } from "../state/store";
import { describe, isTextEntry, keepsArrowKeys } from "./keys";

const TOOLS: Record<string, Tool> = { v: "move", r: "rotate", s: "scale", h: "hand", b: "brush" };
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const NUDGE_GROUP_MS = 600;

let nudge = { gesture: "", at: 0 };


export function onShortcut(event: KeyboardEvent): void {
  const ui = useUi.getState();
  const state = useApp.getState();
  const focused = describe(event.target);
  if ((focused && isTextEntry(focused)) || ui.dialog || ui.confirm || state.recovery || !state.doc) return;
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  let handled = true;

  if (mod && key === "z") (event.shiftKey ? redo : undo)();
  else if (mod && key === "y") redo();
  else if (mod && key === "s") void (event.shiftKey ? saveProjectAs : saveProject)();
  else if (mod && key === "o") void openProject();
  else if (mod && key === "n") void newProject();
  else if (mod && key === "e") ui.open("export");
  else if (mod && key === "d") duplicateSelected();
  else if (mod && key === "t") state.setTransforming(!state.transforming);
  else if (!mod && state.transforming && key === "Escape") state.cancelTransform();
  else if (!mod && state.transforming && key === "Enter") state.setTransforming(false);
  else if (!mod && key === "Escape" && state.solo.length) state.setSolo([]);
  else if (mod && key === "c") copySelected();
  else if (mod && key === "v") pasteLayers();
  else if (mod && key === "0") state.requestFit();
  else if (!mod && (key === "Delete" || key === "Backspace")) deleteSelected();
  else if (!mod && TOOLS[key]) state.setTool(TOOLS[key]);
  else if (!mod && state.tool === "brush" && (key === "[" || key === "]")) state.setBrush({ size: Math.min(2, Math.max(0.005, state.brush.size * (key === "]" ? 1.2 : 1 / 1.2))) });
  else if (!mod && state.tool === "brush" && key === "x") state.setBrush({ erase: !state.brush.erase });
  else if (!mod && ARROWS[key] && !(focused && keepsArrowKeys(focused))) {
    const now = Date.now();
    if (now - nudge.at > NUDGE_GROUP_MS) nudge.gesture = newGestureId();
    nudge.at = now;
    const step = event.shiftKey ? 10 : 1;
    // in transform mode a nudge is part of the transform, which Esc takes back whole
    nudgeSelected(ARROWS[key][0] * step, ARROWS[key][1] * step, state.transformEdit?.gesture ?? nudge.gesture);
  } else handled = false;

  if (handled) event.preventDefault();
}
