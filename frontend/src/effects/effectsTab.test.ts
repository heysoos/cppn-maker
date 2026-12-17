import { describe, expect, it } from "vitest";
import type { Doc, Effect, EffectParam, EffectSpec, Layer, StateMessage } from "../protocol";
import { applyLocal } from "../state/applyCmd";
import { useApp } from "../state/store";
import { chainRows, dropTo, duplicateCommand, removeCommand, isOutside, paramIcon, pickerLook, stepKeyDown, tabLabel, trainingBadge, upToStep } from "./EffectsTab";

const fx = (id: string, enabled = true, params: Effect["params"] = { radius: 0.02 }): Effect => ({ id, kind: "blur", enabled, params });
const layer = (effects: Effect[]): Layer => ({ id: "L", kind: "image", effects, effects_on: true }) as unknown as Layer;

const spec = (training: EffectSpec["training"], note = ""): EffectSpec =>
  ({ kind: "k", label: "K", group: "Blur", help: "", training, training_note: note, local: true, picture: "split", reach: 0, params: [], passes: [], icon: "", example: false }) as EffectSpec;

describe("chainRows", () => {
  it("splits the steps into rows read left to right", () => {
    expect(chainRows(7, 5)).toEqual([
      [0, 1, 2, 3, 4],
      [5, 6],
    ]);
    expect(chainRows(5, 5)).toEqual([[0, 1, 2, 3, 4]]);
    expect(chainRows(0, 5)).toEqual([]);
  });
});

describe("tabLabel", () => {
  it("counts the effects in the stack", () => {
    expect(tabLabel(layer([]))).toBe("Effects");
    expect(tabLabel(layer([fx("a"), fx("b"), fx("c", false)]))).toBe("Effects 3");
  });
});

describe("duplicateCommand", () => {
  it("adds the same kind with the same settings just after it", () => {
    expect(duplicateCommand(layer([fx("a"), fx("b", true, { radius: 0.05 })]), "b")).toEqual({ op: "add_effect", id: "L", kind: "blur", at: 2, params: { radius: 0.05 } });
  });
});

describe("trainingBadge", () => {
  it("marks surrogate and untrained effects, not exact ones", () => {
    expect(trainingBadge(spec("exact"))).toBeNull();
    expect(trainingBadge(spec("soft", "Trains through a smooth stand-in."))).toEqual({ label: "≈ surrogate", help: "Trains through a smooth stand-in." });
    expect(trainingBadge(spec("skip", "Training does not see it."))).toEqual({ label: "not trained", help: "Training does not see it." });
  });
});

describe("dropTo", () => {
  it("turns a drop slot into the final position", () => {
    expect(dropTo(4, 2)).toBe(2); // backwards: lands where the bar is
    expect(dropTo(1, 4)).toBe(3); // forwards: the step itself left a gap
    expect(dropTo(2, 2)).toBeNull(); // dropped where it was
    expect(dropTo(2, 3)).toBeNull();
  });
});

describe("effect commands applied locally", () => {
  const d: Doc = { canvas: { width_px: 10, height_px: 10, dpi: 72, background: null }, layers: [layer([fx("a"), fx("b"), fx("c")])] };
  const ids = (doc: Doc) => doc.layers[0].effects.map((e) => e.id);

  it("sets, moves and removes effects so the canvas shows them at once", () => {
    const set = applyLocal(d, { op: "set_effect", id: "L", effect: "b", props: { enabled: false, params: { radius: 0.07 } } });
    expect(set.layers[0].effects[1]).toEqual({ id: "b", kind: "blur", enabled: false, params: { radius: 0.07 } });
    expect(ids(applyLocal(d, { op: "move_effect", id: "L", effect: "a", to: 2 }))).toEqual(["b", "c", "a"]);
    expect(ids(applyLocal(d, { op: "remove_effect", id: "L", effect: "b" }))).toEqual(["a", "c"]);
    expect(applyLocal(d, { op: "add_effect", id: "L", kind: "blur" })).toBe(d); // the new id is the engine's
  });
});

describe("the selected effect", () => {
  it("follows a newly added effect", () => {
    const d: Doc = { canvas: { width_px: 10, height_px: 10, dpi: 72, background: null }, layers: [layer([fx("a"), fx("fx-new")])] };
    const msg: StateMessage = {
      type: "state",
      doc: d,
      renderKeys: {},
      maskKeys: {},
      undo: { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null },
      project: { path: null, name: "Untitled", dirty: false },
      created: "fx-new",
    };
    useApp.getState().receive(msg);
    expect(useApp.getState().selectedEffect.L).toBe("fx-new");
    useApp.getState().selectEffect("L", "a");
    expect(useApp.getState().selectedEffect.L).toBe("a");
  });
});

describe("a step's pictures", () => {
  it("count the switched-on steps up to it: into a step is the ones before, out of it includes it", () => {
    const l = layer([fx("a"), fx("b", false), fx("c")]);
    expect([0, 1, 2].map((i) => upToStep(l, i))).toEqual([1, 1, 2]);
    expect(upToStep(l, -1)).toBe(0); // the plain layer
  });
});

describe("a picker tile", () => {
  it("is the layer with that effect, at its defaults, after the steps it has", () => {
    const l = { ...layer([fx("a"), fx("b", false)]), adjust: {}, transform: {} } as unknown as Layer;
    const look = pickerLook(l, "twirl");
    expect(look.effects_on).toBe(true);
    expect(look.effects.map((e) => [e.kind, e.enabled, e.params])).toEqual([["blur", true, { radius: 0.02 }], ["twirl", true, {}]]);
  });

  it("leaves out the layer's steps while its effects are switched off", () => {
    const l = { ...layer([fx("a")]), effects_on: false, adjust: {}, transform: {} } as unknown as Layer;
    expect(pickerLook(l, "twirl").effects.map((e) => e.kind)).toEqual(["twirl"]);
  });
});

describe("a step tile's keys", () => {
  const key = (k: string, fromChild = false) => {
    const tile = {};
    const prevented = { yes: false };
    return { e: { key: k, target: fromChild ? {} : tile, currentTarget: tile, preventDefault: () => (prevented.yes = true) }, prevented };
  };

  it("pick the step on Enter or Space, and Space does not scroll", () => {
    let picked = 0;
    const space = key(" ");
    stepKeyDown(space.e, () => picked++);
    expect(picked).toBe(1);
    expect(space.prevented.yes).toBe(true);
    stepKeyDown(key("Enter").e, () => picked++);
    expect(picked).toBe(2);
    stepKeyDown(key("a").e, () => picked++);
    expect(picked).toBe(2);
  });

  it("leave keys pressed on its own buttons to them", () => {
    let picked = 0;
    const space = key(" ", true);
    stepKeyDown(space.e, () => picked++);
    stepKeyDown(key("Enter", true).e, () => picked++);
    expect(picked).toBe(0);
    expect(space.prevented.yes).toBe(false);
  });
});

describe("a setting's icon", () => {
  const p = (name: string, kind: EffectParam["kind"], unit: EffectParam["unit"] = null) => ({ name, kind, unit }) as EffectParam;

  it("says what kind of setting it is", () => {
    expect(paramIcon(p("angle", "amount", "angle"))).toBe("angle");
    expect(paramIcon(p("radius", "amount", "size"))).toBe("radius");
    expect(paramIcon(p("size", "amount"))).toBe("radius");
    expect(paramIcon(p("centre", "point"))).toBe("centre");
    expect(paramIcon(p("amount", "amount"))).toBe("fx");
  });
});

describe("removeCommand", () => {
  it("removes one step by id", () => {
    expect(removeCommand(layer([fx("a"), fx("b")]), "b")).toEqual({ op: "remove_effect", id: "L", effect: "b" });
  });
});

describe("isOutside", () => {
  const inside = { contains: (n: unknown) => n === "in" } as unknown as Node;
  it("is true only for a target outside the picker", () => {
    expect(isOutside(inside, "in" as unknown as EventTarget)).toBe(false);
    expect(isOutside(inside, "out" as unknown as EventTarget)).toBe(true);
    expect(isOutside(null, "out" as unknown as EventTarget)).toBe(false);
  });
});
