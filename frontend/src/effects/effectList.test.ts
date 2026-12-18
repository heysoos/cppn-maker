import { describe, expect, it } from "vitest";
import type { EffectSpec } from "../protocol";
import { DEFAULT_PINS, filterEffects, hitRange, moveCurrent, opensAllEffects, pinnedKinds, pinStore, sideways, togglePin, whereLabel } from "./effectList";

const spec = (kind: string, label: string, group: EffectSpec["group"], help = ""): EffectSpec =>
  ({ kind, label, group, help, training: "exact", training_note: "", local: true, picture: "split", reach: 0, params: [], passes: [], icon: "", example: false }) as EffectSpec;

const CATALOGUE: Record<string, EffectSpec> = Object.fromEntries(
  [
    spec("hue_saturation", "Hue / saturation", "Colour", "Turns the colours round the wheel."),
    spec("invert", "Invert", "Colour", "Light becomes dark."),
    spec("blur", "Blur", "Blur", "Softens the picture."),
    spec("sharpen", "Sharpen", "Blur", "Crisper edges."),
    spec("outline", "Outline", "Edges", "A line round the shape."),
    spec("mirror", "Mirror", "Distort", "Folds the picture onto itself."),
    spec("twirl", "Twirl", "Distort", "Spins round a centre."),
  ].map((s) => [s.kind, s]),
);

function memoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe("pins", () => {
  it("default to the basic ten, leaving out kinds this engine does not have", () => {
    expect(DEFAULT_PINS).toEqual(["tone_curve", "hue_saturation", "invert", "blur", "sharpen", "threshold", "outline", "drop_shadow", "glow", "mirror"]);
    expect([...pinnedKinds(null, CATALOGUE)].sort()).toEqual(["blur", "hue_saturation", "invert", "mirror", "outline", "sharpen"]);
  });

  it("use the saved list when there is one, still only for known kinds", () => {
    expect([...pinnedKinds(["twirl", "glow"], CATALOGUE)]).toEqual(["twirl"]);
    expect([...pinnedKinds([], CATALOGUE)]).toEqual([]);
  });

  it("toggle on and off, starting from the defaults, and keep missing defaults for later", () => {
    const off = togglePin(null, "blur");
    expect(off).not.toContain("blur");
    expect(off).toContain("glow"); // not in this engine yet, but pinned once it is
    const on = togglePin(off, "twirl");
    expect(on).toContain("twirl");
    expect(togglePin(on, "twirl")).not.toContain("twirl");
  });

  it("are kept in the app's storage and reset to the defaults", () => {
    const storage = memoryStorage();
    const store = pinStore(storage);
    expect(store.get()).toBeNull();
    store.toggle("blur");
    expect(pinStore(storage).get()).not.toContain("blur"); // a new run reads what was saved
    store.reset();
    expect(store.get()).toBeNull();
    expect(pinStore(storage).get()).toBeNull();
  });

  it("tell their listeners when they change", () => {
    const store = pinStore(memoryStorage());
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.toggle("blur");
    store.reset();
    off();
    store.toggle("blur");
    expect(calls).toBe(2);
  });

  it("survive storage that cannot be read", () => {
    const broken = { getItem: () => "{not json", setItem: () => undefined, removeItem: () => undefined };
    expect(pinStore(broken).get()).toBeNull();
  });
});

describe("filterEffects", () => {
  const specs = Object.values(CATALOGUE);
  it("groups every effect by family, in the catalogue's order, when nothing is typed", () => {
    const groups = filterEffects(specs, "");
    expect(groups.map(([g]) => g)).toEqual(["Colour", "Blur", "Edges", "Distort"]);
    expect(groups[3][1].map((s) => s.kind)).toEqual(["mirror", "twirl"]);
  });

  it("keeps the effects whose name or help has the words, ignoring case and families left empty", () => {
    expect(filterEffects(specs, "BL").flatMap(([, s]) => s.map((x) => x.kind))).toEqual(["blur"]);
    expect(filterEffects(specs, "edge").flatMap(([, s]) => s.map((x) => x.kind))).toEqual(["sharpen"]);
    expect(filterEffects(specs, "  mirror ").map(([g]) => g)).toEqual(["Distort"]);
    expect(filterEffects(specs, "zzz")).toEqual([]);
  });

  it("puts effects whose name matches before those matched only by their help", () => {
    const groups = filterEffects([spec("a", "Spin", "Distort", "Turns it"), spec("b", "Turn", "Distort", "")], "turn");
    expect(groups[0][1].map((s) => s.kind)).toEqual(["b", "a"]);
  });

  it("marks where the typed words are in the name", () => {
    expect(hitRange("Drop shadow", "sha")).toEqual([5, 8]);
    expect(hitRange("Blur", "")).toBeNull();
    expect(hitRange("Blur", "edge")).toBeNull();
  });
});

describe("moveCurrent", () => {
  const order = ["a", "b", "c"];
  it("moves down and up the list, stopping at the ends", () => {
    expect(moveCurrent(order, "a", 1)).toBe("b");
    expect(moveCurrent(order, "c", 1)).toBe("c");
    expect(moveCurrent(order, "a", -1)).toBe("a");
    expect(moveCurrent(order, "b", -1)).toBe("a");
  });
  it("starts at the first when nothing is current, and is null for an empty list", () => {
    expect(moveCurrent(order, null, 1)).toBe("a");
    expect(moveCurrent(order, "gone", -1)).toBe("a");
    expect(moveCurrent([], null, 1)).toBeNull();
  });
});

describe("sideways", () => {
  // two columns: a, b, c on the left; d, e on the right
  const rects = {
    a: { x: 0, y: 0 },
    b: { x: 0, y: 24 },
    c: { x: 0, y: 48 },
    d: { x: 200, y: 0 },
    e: { x: 200, y: 30 },
  };
  it("goes to the row level with it in the next column", () => {
    expect(sideways(rects, "b", 1)).toBe("e");
    expect(sideways(rects, "c", 1)).toBe("e");
    expect(sideways(rects, "e", -1)).toBe("b");
    expect(sideways(rects, "d", -1)).toBe("a");
  });
  it("stays put at the edge", () => {
    expect(sideways(rects, "a", -1)).toBe("a");
    expect(sideways(rects, "e", 1)).toBe("e");
  });
});

describe("opensAllEffects", () => {
  const key = { key: "Tab", shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };
  const where = { focused: { tag: "BODY" }, keyboardFocus: false, inDialog: false, dialogOpen: false, over: true };
  it("opens on Tab over the Effects tab or the canvas", () => {
    expect(opensAllEffects(key, where)).toBe(true);
    expect(opensAllEffects(key, { ...where, over: false })).toBe(false);
  });
  it("is ignored while typing in a field", () => {
    expect(opensAllEffects(key, { ...where, focused: { tag: "INPUT", type: "text" } })).toBe(false);
    expect(opensAllEffects(key, { ...where, focused: { tag: "TEXTAREA" } })).toBe(false);
    expect(opensAllEffects(key, { ...where, focused: { tag: "DIV", editable: true } })).toBe(false);
  });
  it("leaves Tab to focus moves: in dialogs, while moving by keyboard, and with Shift or a modifier", () => {
    expect(opensAllEffects(key, { ...where, inDialog: true })).toBe(false);
    expect(opensAllEffects(key, { ...where, dialogOpen: true })).toBe(false);
    expect(opensAllEffects(key, { ...where, focused: { tag: "BUTTON" }, keyboardFocus: true })).toBe(false);
    expect(opensAllEffects({ ...key, shiftKey: true }, where)).toBe(false);
    expect(opensAllEffects({ ...key, ctrlKey: true }, where)).toBe(false);
    expect(opensAllEffects({ ...key, key: "a" }, where)).toBe(false);
  });
  it("opens after a click on a button, which leaves focus there", () => {
    expect(opensAllEffects(key, { ...where, focused: { tag: "BUTTON" }, keyboardFocus: false })).toBe(true);
  });
});

describe("whereLabel", () => {
  it("says where an added effect goes, or that a layer is needed", () => {
    expect(whereLabel(null)).toBe("Select a layer to add");
    expect(whereLabel({ effects: [] })).toBe("Adds as step 1");
    expect(whereLabel({ effects: [{}, {}] })).toBe("Adds after step 2");
  });
});
