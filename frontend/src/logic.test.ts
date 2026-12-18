import { beforeEach, describe, expect, it } from "vitest";
import { apply, compose, docToUv, invert, layerLookup, localAffine, maskAffine, maskLookup, reproject, toMat3 } from "./gl/affine";
import type { CPPNLayer, Doc, Layer, StateMessage, Transform } from "./protocol";
import { decodeFrame, encodeFrame } from "./protocol";
import { isTextEntry, keepsArrowKeys } from "./input/keys";
import { Pending } from "./net/pending";
import { MAX_LAYERS, MAX_WIDTH, WEIGHT_BUDGET, paramCount, randomWidths } from "./randomize";
import { fitView, isFresh, keepWhole, plan, RequestLedger, showWhole, visibleCanvas, wantedRegion, type View } from "./render/scheduler";
import { PendingStrokes } from "./render/strokes";
import { copySelected, pasteLayers } from "./actions";
import { toggleChannel, trainedChannels } from "./channels";
import { contentExtent, cursorFor, grabAt, layerBox, scalePivot } from "./transformBox";
import { applyLocal } from "./state/applyCmd";
import { setSender, useApp } from "./state/store";

const T0: Transform = { tx: 0, ty: 0, rotation: 0, scale: 1 };

function cppn(id: string, extra: Partial<CPPNLayer> = {}): CPPNLayer {
  return {
    train: null,
    trained_steps: 0,
    target: false,
    clip: false,
    effects: [],
    effects_on: true,
    id,
    name: id,
    kind: "cppn",
    visible: true,
    opacity: 1,
    blend: "normal",
    transform: { ...T0 },
    mask: null,
    z: [0, 0, 0, 0],
    net: {
      widths: [32, 16],
      activations: [],
      activation: "tanh",
      first_omega0: 30,
      hidden_omega0: 30,
      fourier: false,
      fourier_dim: 128,
      fourier_scale: 3,
      fourier_mode: "classic",
      inputs: ["x", "y", "r"],
      normalize_inputs: false,
      image_inputs: [],
      coord_scale: 2,
      z_dim: 4,
      z_scale: 1,
      output: "rgb",
      alpha: false,
      gradient_loop: false,
      gradient_space: "rgb",
      gradient: [
        [0, "black"],
        [1, "white"],
      ],
      seed: 1,
    },
    ...extra,
  };
}

function doc(...layers: Layer[]): Doc {
  return { canvas: { width_px: 3000, height_px: 2000, dpi: 300, background: null }, layers };
}

function stateMsg(d: Doc, extra: Partial<StateMessage> = {}): StateMessage {
  return {
    type: "state",
    doc: d,
    renderKeys: Object.fromEntries(d.layers.map((l) => [l.id, `k-${l.id}`])),
    maskKeys: Object.fromEntries(d.layers.map((l) => [l.id, null])),
    undo: { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null },
    project: { path: null, name: "Untitled", dirty: false },
    ...extra,
  };
}

describe("frame codec", () => {
  it("round-trips a header and its pixels", () => {
    const pixels = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const frame = decodeFrame(encodeFrame({ kind: "layer", layer: "a", req: 3, width: 2, height: 1, final: true }, pixels));
    expect(frame.header).toEqual({ kind: "layer", layer: "a", req: 3, width: 2, height: 1, final: true });
    expect(Array.from(frame.pixels)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe("affine", () => {
  const t: Transform = { tx: 1, ty: 0, rotation: Math.PI / 2, scale: 2 };

  it("matches the engine's layer-space mapping", () => {
    const [x, y] = apply(localAffine(t), 1, 2);
    expect(x).toBeCloseTo(1, 9);
    expect(y).toBeCloseTo(0, 9);
    [1, 0, 0, 1, 0, 0].forEach((v, i) => expect(localAffine(T0)[i]).toBeCloseTo(v, 12));
  });

  it("inverts and composes", () => {
    const m = localAffine({ tx: -0.2, ty: 0.5, rotation: 0.3, scale: 0.7 });
    const [x, y] = apply(compose(invert(m), m), 0.37, -1.2);
    expect(x).toBeCloseTo(0.37, 9);
    expect(y).toBeCloseTo(-1.2, 9);
  });

  it("re-projects to the identity when the transform has not changed", () => {
    const r = reproject(localAffine(t), localAffine(t));
    [1, 0, 0, 1, 0, 0].forEach((v, i) => expect(r[i]).toBeCloseTo(v, 9));
  });

  it("looks up the old raster at the place the content came from", () => {
    // The layer was rendered at tx = 0 and has since been dragged 0.25 to the right:
    // what is now at x = 1 was at x = 0.75 in the raster.
    const r = reproject(localAffine(T0), localAffine({ ...T0, tx: 0.25 }));
    const [x, y] = apply(r, 1, 0.5);
    expect(x).toBeCloseTo(0.75, 9);
    expect(y).toBeCloseTo(0.5, 9);
  });

  it("maps document points to texture coordinates of the rendered region", () => {
    const region = { x0: -1.5, y0: -1, x1: 1.5, y1: 1, width: 300, height: 200 };
    const m = docToUv(localAffine(T0), localAffine(T0), region);
    expect(apply(m, -1.5, -1).map((v) => +v.toFixed(9))).toEqual([0, 0]);
    expect(apply(m, 1.5, 1).map((v) => +v.toFixed(9))).toEqual([1, 1]);
    expect(Array.from(toMat3([1, 2, 3, 4, 5, 6]))).toEqual([1, 2, 0, 3, 4, 0, 5, 6, 1]);
  });

  it("chains a linked mask through the layer transform, and leaves an unlinked one in document space", () => {
    const mask = { asset: "a", transform: { ...T0, ty: 0.1 }, invert: false, linked: false, channel: "alpha" as const };
    const layer = cppn("a", { transform: { ...T0, tx: 0.5 }, mask });
    expect(apply(maskAffine(layer), 1, 1).map((v) => +v.toFixed(9))).toEqual([1, 0.9]);
    const linked = { ...layer, mask: { ...mask, linked: true } };
    expect(apply(maskAffine(linked), 1, 1).map((v) => +v.toFixed(9))).toEqual([0.5, 0.9]);
  });
});

describe("optimistic commands", () => {
  const d = doc(cppn("a"), cppn("b"));

  it("merges nested layer properties without touching other layers", () => {
    const out = applyLocal(d, { op: "set_layer", id: "a", props: { opacity: 0.4, transform: { tx: 0.3 } } });
    expect(out.layers[0].opacity).toBe(0.4);
    expect(out.layers[0].transform).toEqual({ ...T0, tx: 0.3 });
    expect(out.layers[1]).toBe(d.layers[1]);
    expect(d.layers[0].opacity).toBe(1);
  });

  it("applies network, latent, order, removal and canvas edits", () => {
    expect((applyLocal(d, { op: "set_net", id: "a", props: { coord_scale: 3 } }).layers[0] as CPPNLayer).net.coord_scale).toBe(3);
    expect((applyLocal(d, { op: "set_z", id: "a", z: [1, 2, 3, 4] }).layers[0] as CPPNLayer).z).toEqual([1, 2, 3, 4]);
    expect(applyLocal(d, { op: "move_layer", id: "a", index: 1 }).layers.map((l) => l.id)).toEqual(["b", "a"]);
    expect(applyLocal(d, { op: "remove_layer", id: "a" }).layers.map((l) => l.id)).toEqual(["b"]);
    expect(applyLocal(d, { op: "set_canvas", props: { dpi: 150 } }).canvas.dpi).toBe(150);
  });

  it("leaves the document alone for edits only the engine can resolve, and for unknown layers", () => {
    expect(applyLocal(d, { op: "add_cppn" })).toBe(d);
    expect(applyLocal(d, { op: "reseed", id: "a", seed: 5 })).toBe(d);
    expect(applyLocal(d, { op: "duplicate_layer", id: "a" })).toBe(d);
    expect(applyLocal(d, { op: "set_layer", id: "zzz", props: { opacity: 0 } })).toBe(d);
    expect(applyLocal(d, { op: "move_layer", id: "a", index: 9 })).toBe(d);
  });
});

describe("render scheduling", () => {
  const d = doc(cppn("a"), cppn("b"));
  const view: View = { cx: 0, cy: 0, zoom: 200, width: 800, height: 600, dpr: 1 };
  const keys = { a: "ka", b: "kb" };
  const noMasks = { a: null, b: null };
  const full = () => ({ key: "", region: wantedRegion(d, view)! });

  it("asks for the visible canvas, padded and clipped, at screen resolution", () => {
    // 800 x 600 at 200 px per unit shows x in [-2, 2], y in [-1.5, 1.5]: the whole 3 x 2 canvas.
    expect(visibleCanvas(d, view)).toEqual({ x0: -1.5, y0: -1, x1: 1.5, y1: 1 });
    expect(wantedRegion(d, view)).toEqual({ x0: -1.5, y0: -1, x1: 1.5, y1: 1, width: 600, height: 400 });
    const zoomed = wantedRegion(d, { ...view, zoom: 2000 })!; // sees x in [-0.2, 0.2], y in [-0.15, 0.15]
    expect(zoomed.x0).toBeCloseTo(-0.2 - 0.4 * 0.12, 9);
    expect(zoomed.width).toBe(Math.round((zoomed.x1 - zoomed.x0) * 2000));
    expect(wantedRegion(d, { ...view, cx: 50 })).toBeNull();
  });

  it("caps the raster size", () => {
    const big = wantedRegion(d, { ...view, zoom: 4000, width: 12000, height: 8000 })!;
    expect(Math.max(big.width, big.height)).toBe(4096);
  });

  it("requests every visible layer when nothing is cached, and nothing when all are fresh", () => {
    const empty = { doc: d, renderKeys: keys, maskKeys: noMasks, layers: new Map(), masks: new Map(), view };
    expect(plan(empty)).toEqual({ layers: ["a", "b"], masks: [] });
    const layers = new Map([
      ["a", { ...full(), key: "ka" }],
      ["b", { ...full(), key: "kb" }],
    ]);
    expect(plan({ ...empty, layers })).toEqual({ layers: [], masks: [] });
  });

  it("re-renders only the layer whose key changed, and never for compositor-only edits", () => {
    const layers = new Map([
      ["a", { ...full(), key: "ka" }],
      ["b", { ...full(), key: "kb" }],
    ]);
    const base = { doc: d, renderKeys: keys, maskKeys: noMasks, layers, masks: new Map(), view };
    expect(plan({ ...base, renderKeys: { a: "ka2", b: "kb" } }).layers).toEqual(["a"]);
    const faded = applyLocal(d, { op: "set_layer", id: "a", props: { opacity: 0.2, blend: "screen" } });
    expect(plan({ ...base, doc: faded })).toEqual({ layers: [], masks: [] });
  });

  it("skips hidden layers and picks them up when shown", () => {
    const hidden = applyLocal(d, { op: "set_layer", id: "a", props: { visible: false } });
    const base = { doc: hidden, renderKeys: keys, maskKeys: noMasks, layers: new Map(), masks: new Map(), view };
    expect(plan(base).layers).toEqual(["b"]);
    expect(plan({ ...base, doc: d }).layers).toEqual(["a", "b"]);
  });

  it("keeps a raster through a small pan or zoom-out but replaces it when zooming in past its resolution", () => {
    const cached = { ...full(), key: "ka" };
    expect(isFresh(cached, "ka", d, { ...view, cx: 0.3 })).toBe(true);
    expect(isFresh(cached, "ka", d, { ...view, zoom: 100 })).toBe(true);
    expect(isFresh(cached, "ka", d, { ...view, zoom: 240 })).toBe(true); // within 0.8 of the needed density
    expect(isFresh(cached, "ka", d, { ...view, zoom: 400 })).toBe(false);
    const zoomedIn = { key: "ka", region: wantedRegion(d, { ...view, zoom: 2000 })! };
    expect(isFresh(zoomedIn, "ka", d, { ...view, zoom: 2000, cx: 0.02 })).toBe(true); // inside the padding
    expect(isFresh(zoomedIn, "ka", d, { ...view, zoom: 2000, cx: 0.3 })).toBe(false);
  });

  it("tracks mask rasters by their own key", () => {
    const mask = { asset: "m", transform: { ...T0 }, invert: false, linked: false, channel: "alpha" as const };
    const masked = doc(cppn("a", { mask }), cppn("b"));
    const layers = new Map([
      ["a", { ...full(), key: "ka" }],
      ["b", { ...full(), key: "kb" }],
    ]);
    const base = { doc: masked, renderKeys: keys, maskKeys: { a: "ma", b: null }, layers, masks: new Map(), view };
    expect(plan(base)).toEqual({ layers: [], masks: ["a"] });
    expect(plan({ ...base, masks: new Map([["a", { ...full(), key: "ma" }]]) })).toEqual({ layers: [], masks: [] });
  });

  it("fits the canvas in the view", () => {
    expect(fitView(d, 800, 600, 50)).toEqual({ cx: 0, cy: 0, zoom: Math.min(700 / 3, 500 / 2) });
  });
});

describe("store reconciliation", () => {
  let sent: any[] = [];
  beforeEach(() => {
    sent = [];
    setSender((m) => sent.push(m));
    useApp.setState({ doc: null, lastSeq: 0, selectedId: null, selectedIds: [], gestures: 0, message: null, needsFit: true });
    useApp.getState().receive(stateMsg(doc(cppn("a"), cppn("b"))));
  });

  it("Esc puts a transform back as it was, under the transform's own gesture", () => {
    const state = useApp.getState();
    state.setTransforming(true);
    const gesture = useApp.getState().transformEdit!.gesture;
    state.sendCmd({ op: "set_layer", id: "b", props: { transform: { tx: 0.4, scale: 2 } } }, gesture);
    useApp.getState().cancelTransform();
    expect(useApp.getState().transforming).toBe(false);
    expect(useApp.getState().transformEdit).toBeNull();
    const last = sent[sent.length - 1];
    expect(last).toMatchObject({ gesture, cmd: { op: "set_layer", id: "b", props: { transform: T0 } } });
    expect(useApp.getState().doc!.layers[1].transform).toEqual(T0);
  });

  it("selects a layer the engine made even when its reply arrives behind a newer edit", () => {
    useApp.getState().select("a");
    useApp.getState().sendCmd({ op: "add_paint", above: "a", id: "p1" } as any);
    useApp.getState().sendCmd({ op: "paint", layer: "p1" } as any); // the stroke follows at once
    const made = doc(cppn("a"), { ...cppn("p1"), kind: "paint" } as any, cppn("b"));
    useApp.getState().receive({ ...stateMsg(made), ack: 1, created: "p1" } as any); // stale: seq 2 is out
    expect(useApp.getState().selectedIds).toEqual(["a"]);
    useApp.getState().receive({ ...stateMsg(made), ack: 2 } as any);
    expect(useApp.getState().selectedIds).toEqual(["p1"]);
  });

  it("jumps to the layer that trains: selects it alone and opens its Train tab", () => {
    useApp.getState().select("b");
    useApp.getState().setPanelTab("network");
    useApp.setState({ training: { layer: "a", status: "running" } as any });
    useApp.getState().showTraining();
    expect(useApp.getState().selectedIds).toEqual(["a"]);
    expect(useApp.getState().panelTab).toBe("train");
    useApp.setState({ training: null });
    useApp.getState().setPanelTab("layer");
    useApp.getState().showTraining(); // nothing trains: nothing changes
    expect(useApp.getState().panelTab).toBe("layer");
  });

  it("keeps the recent projects the engine lists, for File > Open recent", () => {
    const recent = [{ path: "C:/art/a.cppn", name: "a.cppn", folder: "C:/art", thumb: "/api/recent/0/thumb?t=1" }];
    useApp.getState().receive({ type: "meta", presets: [], blendModes: [], recent });
    expect(useApp.getState().recent).toEqual(recent);
    useApp.getState().receive({ type: "meta", presets: [], blendModes: [] });
    expect(useApp.getState().recent).toEqual([]); // an older engine lists none
  });

  it("keeps the same effect catalogue object when meta comes again unchanged, so no shader is rebuilt", () => {
    const spec = { kind: "blur", label: "Blur", passes: ["void main() {}"] } as never;
    useApp.getState().receive({ type: "meta", presets: [], blendModes: [], effects: [spec] });
    const first = useApp.getState().effectCatalogue;
    useApp.getState().receive({ type: "meta", presets: [{ name: "new" } as never], blendModes: [], effects: [JSON.parse(JSON.stringify(spec))] });
    expect(useApp.getState().effectCatalogue).toBe(first);
    useApp.getState().receive({ type: "meta", presets: [], blendModes: [], effects: [{ ...(spec as object), passes: ["changed"] } as never] });
    expect(useApp.getState().effectCatalogue).not.toBe(first);
  });

  it("selects the top layer when a document arrives", () => {
    expect(useApp.getState().selectedId).toBe("b");
    expect(useApp.getState().renderKeys).toEqual({ a: "k-a", b: "k-b" });
  });

  it("solo is its own set of layers: selecting neither starts nor moves it", () => {
    const { setSolo, select } = useApp.getState();
    setSolo([]);
    select("a");
    expect(useApp.getState().solo).toEqual([]); // selecting alone never soloes
    setSolo(["a", "b"]);
    select("b");
    expect(useApp.getState()).toMatchObject({ solo: ["a", "b"], selectedId: "b" });
    setSolo([]);
    expect(useApp.getState()).toMatchObject({ solo: [], selectedId: "b" });
  });

  it("a new layer joins the solo so it can be seen, and a deleted one leaves it", () => {
    const { setSolo, receive } = useApp.getState();
    setSolo(["a"]);
    receive(stateMsg(doc(cppn("a"), cppn("b"), cppn("c")), { created: "c" }));
    expect(useApp.getState().solo).toEqual(["a", "c"]);
    receive(stateMsg(doc(cppn("b"), cppn("c"))));
    expect(useApp.getState().solo).toEqual(["c"]);
    setSolo([]);
    receive(stateMsg(doc(cppn("b"), cppn("c"), cppn("d")), { created: "d" }));
    expect(useApp.getState().solo).toEqual([]); // nothing soloed: a new layer starts none
  });

  it("applies an edit locally at once and sends it with an increasing sequence number", () => {
    const { sendCmd } = useApp.getState();
    sendCmd({ op: "set_layer", id: "a", props: { opacity: 0.5 } }, "g1");
    sendCmd({ op: "set_layer", id: "a", props: { opacity: 0.25 } }, "g1");
    expect(useApp.getState().doc!.layers[0].opacity).toBe(0.25);
    expect(sent.map((m) => [m.type, m.seq, m.gesture])).toEqual([
      ["cmd", 1, "g1"],
      ["cmd", 2, "g1"],
    ]);
  });

  it("ignores the engine's reply to an older edit while a newer one is in flight", () => {
    const { sendCmd, receive } = useApp.getState();
    const d = useApp.getState().doc!;
    sendCmd({ op: "set_layer", id: "a", props: { transform: { tx: 0.1 } } });
    sendCmd({ op: "set_layer", id: "a", props: { transform: { tx: 0.2 } } });
    receive(stateMsg(applyLocal(d, { op: "set_layer", id: "a", props: { transform: { tx: 0.1 } } }), { ack: 1 }));
    expect(useApp.getState().doc!.layers[0].transform.tx).toBe(0.2); // did not snap back
    receive(stateMsg(applyLocal(d, { op: "set_layer", id: "a", props: { transform: { tx: 0.2 } } }), { ack: 2, renderKeys: { a: "new", b: "k-b" } }));
    expect(useApp.getState().renderKeys.a).toBe("new");
  });

  it("shows the engine's state and message when an edit is rejected", () => {
    const { sendCmd, receive } = useApp.getState();
    const d = useApp.getState().doc!;
    sendCmd({ op: "set_layer", id: "a", props: { opacity: 7 } });
    receive({ type: "error", message: "opacity must be between 0 and 1", ack: 1 });
    receive(stateMsg(d, { ack: 1 }));
    expect(useApp.getState().doc!.layers[0].opacity).toBe(1);
    expect(useApp.getState().message).toEqual({ text: "opacity must be between 0 and 1", kind: "error" });
  });

  it("selects a layer the engine just created, and falls back when the selection disappears", () => {
    const { receive } = useApp.getState();
    receive(stateMsg(doc(cppn("a"), cppn("b"), cppn("c")), { created: "c" }));
    expect(useApp.getState().selectedId).toBe("c");
    receive(stateMsg(doc(cppn("a"))));
    expect(useApp.getState().selectedId).toBe("a");
  });

  it("selects the layer and the effect an example is about", () => {
    const { receive } = useApp.getState();
    const fx = { id: "fx-1", kind: "threshold", params: {}, enabled: true };
    receive(stateMsg(doc(cppn("a"), cppn("t"), cppn("p", { effects: [fx] })), { created: "fx-1", select: "p" }));
    expect(useApp.getState()).toMatchObject({ selectedId: "p", selectedIds: ["p"], selectedEffect: { p: "fx-1" } });
  });

  it("delays renders until a gesture has settled", () => {
    const { beginGesture, endGesture } = useApp.getState();
    beginGesture();
    expect(useApp.getState().gestures).toBe(1);
    const before = Date.now();
    endGesture();
    expect(useApp.getState().gestures).toBe(0);
    expect(useApp.getState().settleAt).toBeGreaterThanOrEqual(before + 120);
  });

  it("tracks export progress and clears it when done", () => {
    const { receive } = useApp.getState();
    receive({ type: "export_progress", stage: "image", done: 3, total: 20 });
    expect(useApp.getState().exporting).toEqual({ stage: "image", done: 3, total: 20 });
    receive({ type: "export_done", path: "out.tif" });
    expect(useApp.getState().exporting).toBeNull();
  });
});

describe("render requests in flight", () => {
  it("asks once for the same picture of the same region", () => {
    const ledger = new RequestLedger();
    expect(ledger.want("layer:a", "k1", "r1")).toBe(1);
    expect(ledger.want("layer:a", "k1", "r1")).toBeNull();
    expect(ledger.want("layer:a", "k2", "r1")).toBe(2);
    expect(ledger.want("layer:b", "k1", "r1")).toBe(3);
  });

  it("accepts frames only from the newest request for a layer", () => {
    const ledger = new RequestLedger();
    const old = ledger.want("layer:a", "k1", "r1")!;
    const newer = ledger.want("layer:a", "k1", "r2")!;
    expect(ledger.accepts("layer:a", old, false)).toBe(false);
    expect(ledger.accepts("layer:a", newer, false)).toBe(true);
    expect(ledger.accepts("layer:a", newer, true)).toBe(true);
  });

  it("asks again once the finished picture is no longer cached", () => {
    const ledger = new RequestLedger();
    const req = ledger.want("layer:a", "k1", "r1")!;
    ledger.accepts("layer:a", req, true);
    expect(ledger.want("layer:a", "k1", "r1")).toBe(2);
  });

  it("forgets layers that left the document, so reopening a project renders them again", () => {
    const ledger = new RequestLedger();
    ledger.want("layer:a", "k1", "r1");
    ledger.want("mask:a", "m1", "r1");
    ledger.want("layer:b", "k1", "r1");
    ledger.keep(new Set(["b"]));
    expect(ledger.want("layer:a", "k1", "r1")).toBe(4);
    expect(ledger.want("mask:a", "m1", "r1")).toBe(5);
    expect(ledger.want("layer:b", "k1", "r1")).toBeNull();
  });
});

describe("review fixes", () => {
  it("shows an export as running from the moment it is started until the engine says it ended", () => {
    const { beginExport, receive } = useApp.getState();
    beginExport();
    expect(useApp.getState().exporting).toEqual({ stage: "image", done: 0, total: 0 });
    receive({ type: "export_progress", stage: "image", done: 1, total: 4 });
    expect(useApp.getState().exporting).toEqual({ stage: "image", done: 1, total: 4 });
    receive({ type: "error", message: "export failed: out of memory" });
    expect(useApp.getState().exporting).toBeNull();
  });

  it("a request that will never be answered can be asked for again", () => {
    const ledger = new RequestLedger();
    const req = ledger.want("mask:a", "m1", "r1")!;
    ledger.settle("mask:a", req + 1); // an answer to some other request changes nothing
    expect(ledger.want("mask:a", "m1", "r1")).toBeNull();
    ledger.settle("mask:a", req);
    expect(ledger.want("mask:a", "m1", "r1")).toBe(req + 1);
    ledger.clear(); // the connection dropped: nothing sent before will be answered
    expect(ledger.want("mask:a", "m1", "r1")).toBe(req + 2);
  });

  it("allows one file dialog at a time and gives up cleanly when the connection drops", async () => {
    const picks = new Pending<string | null>();
    const first = picks.begin()!;
    expect(picks.begin()).toBeNull(); // a second click while the dialog is open does nothing
    picks.resolve(first.id + 1, "wrong.cppn"); // not this request's answer
    picks.resolve(first.id, "a.cppn");
    await expect(first.promise).resolves.toBe("a.cppn");
    const second = picks.begin()!;
    picks.cancel(null);
    await expect(second.promise).resolves.toBeNull();
    expect(picks.begin()).not.toBeNull();
  });

  it("leaves typing keys to text fields and arrow keys to sliders", () => {
    expect(isTextEntry({ tag: "INPUT", type: "text" })).toBe(true);
    expect(isTextEntry({ tag: "TEXTAREA" })).toBe(true);
    expect(isTextEntry({ tag: "DIV", editable: true })).toBe(true);
    expect(isTextEntry({ tag: "INPUT", type: "range" })).toBe(false);
    expect(isTextEntry({ tag: "BUTTON" })).toBe(false);
    expect(keepsArrowKeys({ tag: "INPUT", type: "range" })).toBe(true);
    expect(keepsArrowKeys({ tag: "SELECT" })).toBe(true);
    expect(keepsArrowKeys({ tag: "BUTTON" })).toBe(false);
  });
});

describe("randomize", () => {
  const rng = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  it("rolls 1 to 8 layers that fit the weight budget", () => {
    for (let s = 1; s <= 40; s++) {
      const widths = randomWidths(3, 16, new Map(), rng(s));
      expect(widths.length).toBeGreaterThanOrEqual(1);
      expect(widths.length).toBeLessThanOrEqual(MAX_LAYERS);
      expect(widths.every((w) => Number.isInteger(w) && w >= 8 && w <= MAX_WIDTH)).toBe(true);
      expect(paramCount(widths, 3, 16)).toBeLessThanOrEqual(WEIGHT_BUDGET);
    }
  });

  it("keeps locked layers exactly where they are", () => {
    for (let s = 1; s <= 20; s++) {
      const widths = randomWidths(3, 16, new Map([[0, 400], [3, 7]]), rng(s));
      expect(widths.length).toBeGreaterThanOrEqual(4);
      expect(widths[0]).toBe(400);
      expect(widths[3]).toBe(7);
    }
  });

  it("counts weights the way the engine builds them", () => {
    // (inputs + latent) into the first layer, hidden layers with biases, readout without
    expect(paramCount([512, 64, 3], 3, 16)).toBe(19 * 512 + 513 * 64 + 65 * 3 + 3 * 3);
  });
});

describe("brush strokes waiting for the engine", () => {
  // one pixel of full brush coverage, as the stroke canvas holds it (coverage in the red channel)
  const full = new Uint8ClampedArray([255, 255, 255, 255]);
  const spot = { x: 1, y: 0, width: 1, height: 1 };
  const hide = { mode: 1 as const, opacity: 1, value: 0, colour: [1, 1, 1] as [number, number, number] };
  const at = (p: PendingStrokes) => Array.from(p.over.subarray(4, 8));

  it("keeps an earlier stroke on screen when the next one is drawn", () => {
    const p = new PendingStrokes("a", "mask", 2, 1);
    p.bake(full, { x: 0, y: 0, width: 1, height: 1 }, hide, 1);
    p.bake(full, spot, hide, 2);
    expect(Array.from(p.over)).toEqual([0, 0, 0, 255, 0, 0, 0, 255]);
    expect(p.seq).toBe(2);
  });

  it("lets a later reveal undo an earlier hide in the same spot", () => {
    const p = new PendingStrokes("a", "mask", 2, 1);
    p.bake(full, spot, hide, 1);
    p.bake(full, spot, { ...hide, value: 1 }, 2);
    expect(at(p)).toEqual([255, 255, 255, 255]);
  });

  it("builds up soft strokes the way the engine does, one after the other", () => {
    const p = new PendingStrokes("a", "mask", 2, 1);
    p.bake(full, spot, { ...hide, opacity: 0.5 }, 1);
    p.bake(full, spot, { ...hide, opacity: 0.5 }, 2);
    expect(at(p)[3]).toBeGreaterThanOrEqual(190); // 1 - 0.5 * 0.5 = 0.75 hidden
    expect(at(p)[3]).toBeLessThanOrEqual(192);
  });

  it("erases paint that is still waiting, and the pixels under it", () => {
    const p = new PendingStrokes("a", "layer", 2, 1);
    p.bake(full, spot, { mode: 2, opacity: 1, value: 1, colour: [1, 0, 0] }, 1);
    expect(at(p)).toEqual([255, 0, 0, 255]);
    p.bake(full, spot, { mode: 3, opacity: 1, value: 0, colour: [1, 0, 0] }, 2);
    expect(at(p)[3]).toBe(0);
    expect(p.cut[1]).toBe(255);
    expect(p.cut[0]).toBe(0);
  });

  it("gives way only to the engine's picture that holds every stroke", () => {
    const p = new PendingStrokes("a", "mask", 2, 1);
    p.bake(full, spot, hide, 4);
    p.bake(full, spot, hide, 5);
    expect(p.confirmedBy("k4", 4, "k4")).toBe(false); // the picture after the first stroke only
    expect(p.confirmedBy("k4", 5, "k5")).toBe(false); // an older picture, though the engine has both strokes
    expect(p.confirmedBy("k5", 5, "k5")).toBe(true);
  });

  it("records what the engine has answered, so waiting strokes know when they are in", () => {
    setSender(() => {});
    useApp.setState({ doc: null, lastSeq: 0, lastAck: 0 });
    useApp.getState().receive(stateMsg(doc(cppn("a"))));
    useApp.getState().sendCmd({ op: "set_layer", id: "a", props: { opacity: 0.5 } });
    expect(useApp.getState().lastAck).toBe(0);
    useApp.getState().receive({ ...stateMsg(doc(cppn("a"))), ack: 1 });
    expect(useApp.getState().lastAck).toBe(1);
    useApp.getState().sendCmd({ op: "set_layer", id: "a", props: { opacity: 0.2 } });
    useApp.getState().receive({ type: "error", message: "no", ack: 2 }); // a refused edit is answered too
    expect(useApp.getState().lastAck).toBe(2);
  });
});

describe("pictures made from an image that has since been replaced", () => {
  const region = { x0: -1.5, y0: -1, x1: 1.5, y1: 1, width: 300, height: 200 };
  const mask = { asset: "old", transform: { ...T0, ty: 0.1 }, invert: true, linked: true, channel: "luma" as const };
  const before = cppn("a", { transform: { ...T0, tx: 0.5 }, mask });
  const raster = { toLocal: maskAffine(before), region, asset: "old", invert: true };
  const asRendered = docToUv(raster.toLocal, raster.toLocal, region);

  it("shows a mask as it was rendered while a stroke's rebuilt mask is on its way", () => {
    // the engine redrew the inverted mask the right way up, on the canvas: new image, new placement, no invert
    const after = { ...before, mask: { ...mask, asset: "new", invert: false, transform: { ...T0, tx: -0.5 } } };
    const look = maskLookup(after, raster);
    expect(look.invert).toBe(true);
    look.uv.forEach((v, i) => expect(v).toBeCloseTo(asRendered[i], 9));
  });

  it("follows the mask's switches and placement at once while the image is the same", () => {
    const after = { ...before, mask: { ...mask, invert: false, transform: { ...T0, ty: 0.3 } } };
    const look = maskLookup(after, raster);
    expect(look.invert).toBe(false);
    const moved = docToUv(raster.toLocal, maskAffine(after), region);
    look.uv.forEach((v, i) => expect(v).toBeCloseTo(moved[i], 9));
    expect(moved[5]).not.toBeCloseTo(asRendered[5], 6);
  });

  it("shows a paint layer where it was rendered until its redrawn picture arrives", () => {
    const image = { ...cppn("p", { transform: { ...T0, tx: 0.5 } }), kind: "image" as const, asset: "old" } as unknown as Layer;
    const shown = { toLocal: localAffine(image.transform), region, asset: "old" };
    const redrawn = { ...image, asset: "new", transform: T0 } as Layer; // put back on the canvas by the stroke
    layerLookup(redrawn, shown).forEach((v, i) => expect(v).toBeCloseTo(docToUv(shown.toLocal, shown.toLocal, region)[i], 9));
    const dragged = { ...image, transform: { ...T0, tx: 0.75 } } as Layer;
    layerLookup(dragged, shown).forEach((v, i) => expect(v).toBeCloseTo(docToUv(shown.toLocal, localAffine(dragged.transform), region)[i], 9));
    // a network's picture has no image behind it: it always follows the layer
    layerLookup(dragged, { toLocal: shown.toLocal, region }).forEach((v, i) => expect(v).toBeCloseTo(docToUv(shown.toLocal, localAffine(dragged.transform), region)[i], 9));
  });
});

describe("strokes the engine will never draw", () => {
  const full = new Uint8ClampedArray([255, 255, 255, 255]);
  const hide = { mode: 1 as const, opacity: 1, value: 0, colour: [1, 1, 1] as [number, number, number] };
  const waiting = () => {
    const p = new PendingStrokes("a", "mask", 1, 1);
    p.bake(full, { x: 0, y: 0, width: 1, height: 1 }, hide, 3);
    return p;
  };

  it("keeps waiting while the engine has not answered, or a new picture is due", () => {
    expect(waiting().nothingComing(2, "k0", "k0")).toBe(false); // not answered yet
    expect(waiting().nothingComing(3, "k1", "k0")).toBe(false); // answered: the mask changed, its picture is coming
  });

  it("lets go when the stroke was undone or refused, since the picture on screen is already the right one", () => {
    expect(waiting().nothingComing(3, "k0", "k0")).toBe(true);
    expect(waiting().nothingComing(3, null, undefined)).toBe(true); // undone back to no mask at all
  });
});

describe("copying and pasting layers", () => {
  let sent: any[] = [];
  beforeEach(() => {
    sent = [];
    setSender((m) => sent.push(m));
    useApp.setState({ doc: null, lastSeq: 0, selectedId: null, selectedIds: [], message: null });
    useApp.getState().receive(stateMsg(doc(cppn("a"), cppn("b"), cppn("c"))));
  });

  it("copies every selected layer in one go and says so", () => {
    useApp.getState().select("a");
    useApp.getState().select("c", "toggle");
    copySelected();
    expect(sent).toEqual([{ type: "copy", layers: ["a", "c"] }]);
    expect(useApp.getState().message).toEqual({ text: "Copied 2 layers", kind: "info" });
  });

  it("pastes once, above the selected layer, however many are selected", () => {
    useApp.getState().select("a");
    useApp.getState().select("b", "toggle");
    pasteLayers();
    expect(sent.map((m) => m.cmd)).toEqual([{ op: "paste_layers", above: "b" }]);
    expect(useApp.getState().doc!.layers.length).toBe(3); // the engine adds them: nothing is guessed here
  });
});

describe("which outputs an objective trains", () => {
  it("trains everything the layer has unless told otherwise", () => {
    expect(trainedChannels("", false)).toBe("rgb");
    expect(trainedChannels("", true)).toBe("rgba");
    expect(trainedChannels("a", true)).toBe("a");
    expect(trainedChannels("ga", false)).toBe("g"); // a layer without transparency has none to train
  });

  it("switches one output off and on, and goes back to 'all' when all are on", () => {
    expect(toggleChannel("", "a", true)).toBe("rgb");
    expect(toggleChannel("rgb", "a", true)).toBe("");
    expect(toggleChannel("", "g", false)).toBe("rb");
    expect(toggleChannel("rb", "g", false)).toBe("");
    expect(toggleChannel("r", "b", true)).toBe("rb");
  });

  it("never switches the last output off", () => {
    expect(toggleChannel("a", "a", true)).toBe("a");
    expect(toggleChannel("r", "r", false)).toBe("r");
  });
});

describe("the transform box", () => {
  const aspect = 1.5;
  const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));

  it("is the canvas itself for a layer that has not been moved", () => {
    const box = layerBox(T0, aspect);
    near(box.centre, [0, 0]);
    near(box.corners.flat(), [-1.5, -1, 1.5, -1, 1.5, 1, -1.5, 1]);
  });

  it("follows the layer when it is moved, scaled and turned", () => {
    const box = layerBox({ tx: 1, ty: 0.5, rotation: Math.PI / 2, scale: 0.5 }, aspect);
    near(box.centre, [1, 0.5]);
    near(box.corners[0], [1.5, -0.25]); // the top-left corner, a quarter turn on and at half size
    near(box.corners[2], [0.5, 1.25]);
  });

  it("grabs a corner to scale, the inside to move and the outside to turn", () => {
    const box = layerBox(T0, aspect);
    expect(grabAt(box, 1.48, 0.97, 0.05)).toEqual({ kind: "scale", handle: 2 });
    expect(grabAt(box, 0.2, -0.3, 0.05)).toEqual({ kind: "move" });
    expect(grabAt(box, 1.9, 0, 0.05)).toEqual({ kind: "rotate" });
    const turned = layerBox({ ...T0, rotation: Math.PI / 4 }, aspect);
    expect(grabAt(turned, 1.4, 0.9, 0.05)).toEqual({ kind: "rotate" }); // inside the canvas, outside the turned box
  });

  it("scales from the opposite corner, or from the centre when asked", () => {
    const box = layerBox({ ...T0, tx: 0.2 }, aspect);
    near(scalePivot(box, 2, false), box.corners[0]);
    near(scalePivot(box, 1, false), box.corners[3]);
    near(scalePivot(box, 2, true), [0.2, 0]);
  });

  it("frames only what an image layer shows", () => {
    // a 100 x 50 image contain-fits a 1.5 canvas at half extents (1.5, 0.75); its opaque part is the middle half
    const extent = contentExtent(100, 50, aspect, [0.25, 0.25, 0.75, 0.75]);
    near(extent, [-0.75, -0.375, 0.75, 0.375]);
    const box = layerBox({ ...T0, tx: 1 }, aspect, extent);
    near(box.corners.flat(), [0.25, -0.375, 1.75, -0.375, 1.75, 0.375, 0.25, 0.375]);
    near(box.centre, [1, 0]);
    near(contentExtent(100, 50, aspect, null), [-1.5, -0.75, 1.5, 0.75]); // nothing opaque: the whole image
  });

  it("has a handle in the middle of each edge that scales from the opposite edge", () => {
    const box = layerBox(T0, aspect);
    expect(grabAt(box, 0.02, -0.98, 0.05)).toEqual({ kind: "scale", handle: 4 }); // top
    expect(grabAt(box, 1.49, 0.01, 0.05)).toEqual({ kind: "scale", handle: 5 }); // right
    near(scalePivot(box, 4, false), [0, 1]);
    near(scalePivot(box, 5, false), [-1.5, 0]);
  });

  it("shows a cursor for what a press would do", () => {
    const box = layerBox(T0, aspect);
    expect(cursorFor({ kind: "move" }, box)).toBe("move");
    expect(cursorFor({ kind: "rotate" }, box)).toBe("var(--cursor-rotate)");
    expect(cursorFor({ kind: "scale", handle: 5 }, box)).toBe("ew-resize");
    expect(cursorFor({ kind: "scale", handle: 4 }, box)).toBe("ns-resize");
    const square = layerBox(T0, 1);
    expect(cursorFor({ kind: "scale", handle: 0 }, square)).toBe("nwse-resize");
    expect(cursorFor({ kind: "scale", handle: 1 }, square)).toBe("nesw-resize");
    const turned = layerBox({ ...T0, rotation: Math.PI / 2 }, aspect);
    expect(cursorFor({ kind: "scale", handle: 5 }, turned)).toBe("ns-resize"); // the right edge, turned a quarter, faces down
  });

  it("is left by choosing a tool", () => {
    useApp.getState().setTransforming(true);
    expect(useApp.getState().transforming).toBe(true);
    useApp.getState().setTool("rotate");
    expect(useApp.getState().transforming).toBe(false);
  });
});

describe("the picture of the whole canvas kept for zooming back out", () => {
  const d = doc(cppn("a"));
  const fit: View = { cx: 0, cy: 0, zoom: 200, width: 800, height: 600, dpr: 1 }; // shows the whole 3 x 2 canvas
  const close: View = { ...fit, zoom: 2000 };
  const whole = { key: "k", region: wantedRegion(d, fit)! };
  const detail = { key: "k", region: wantedRegion(d, close)! };

  it("is kept when a close-up replaces it, and not when another whole picture does", () => {
    expect(keepWhole({ ...whole, final: true }, detail.region, d)).toBe(true);
    expect(keepWhole({ ...whole, final: true }, whole.region, d)).toBe(false);
    expect(keepWhole({ ...detail, final: true }, wantedRegion(d, { ...close, cx: 0.5 })!, d)).toBe(false); // a close-up is not the whole canvas
    expect(keepWhole({ ...whole, final: false }, detail.region, d)).toBe(false); // a rough first pass is not worth keeping
    expect(keepWhole(undefined, detail.region, d)).toBe(false);
  });

  it("is shown again when the view goes back out, so nothing has to be rendered", () => {
    expect(showWhole(detail, whole, "k", d, fit)).toBe(true);
    const layers = new Map([["a", whole]]); // what the compositor reports once it has swapped it in
    expect(plan({ doc: d, renderKeys: { a: "k" }, maskKeys: { a: null }, layers, masks: new Map(), view: fit })).toEqual({ layers: [], masks: [] });
  });

  it("is left alone while the close-up covers what is on screen", () => {
    expect(showWhole(detail, whole, "k", d, close)).toBe(false);
    expect(showWhole(detail, whole, "k", d, { ...close, zoom: 4000 })).toBe(false); // zooming further in
  });

  it("is never shown once the layer has changed", () => {
    expect(showWhole({ ...detail, key: "k2" }, whole, "k2", d, fit)).toBe(false);
    expect(showWhole(detail, undefined, "k", d, fit)).toBe(false);
  });

  it("stands in, though too coarse, when the close-up covers little of what is on screen", () => {
    const between: View = { ...fit, zoom: 400 }; // sees x in [-1, 1], y in [-0.75, 0.75]: far more than the close-up holds
    expect(isFresh(whole, "k", d, between)).toBe(false); // a sharper one is still asked for
    expect(showWhole(detail, whole, "k", d, between)).toBe(true);
  });

  it("does not replace a sharp close-up that still covers most of the screen", () => {
    const nudged: View = { ...close, cx: 0.06 }; // a small pan past the close-up's edge
    expect(showWhole(detail, whole, "k", d, nudged)).toBe(false);
  });
});
