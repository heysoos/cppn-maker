// Keyboard shortcuts. Typing in a field never triggers one.
import { deleteSelected, duplicateSelected, newProject, nudgeSelected, openProject, redo, saveProject, saveProjectAs, undo, useUi } from "../actions";
import { newGestureId, useApp, type Tool } from "../state/store";

const TOOLS: Record<string, Tool> = { v: "move", r: "rotate", s: "scale", h: "hand" };
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const NUDGE_GROUP_MS = 600;

let nudge = { gesture: "", at: 0 };

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !["range", "checkbox", "color"].includes(target.type);
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
}

export function onShortcut(event: KeyboardEvent): void {
  const ui = useUi.getState();
  const state = useApp.getState();
  if (typing(event.target) || ui.dialog || ui.confirm || state.recovery || !state.doc) return;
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
  else if (mod && key === "0") state.requestFit();
  else if (!mod && (key === "Delete" || key === "Backspace")) deleteSelected();
  else if (!mod && TOOLS[key]) state.setTool(TOOLS[key]);
  else if (!mod && ARROWS[key]) {
    const now = Date.now();
    if (now - nudge.at > NUDGE_GROUP_MS) nudge.gesture = newGestureId();
    nudge.at = now;
    const step = event.shiftKey ? 10 : 1;
    nudgeSelected(ARROWS[key][0] * step, ARROWS[key][1] * step, nudge.gesture);
  } else handled = false;

  if (handled) event.preventDefault();
}
