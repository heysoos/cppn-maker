// The live canvas: WebGL composite, a 2D overlay for the frame and crop marks, pointer tools,
// and the loop that asks the engine for rasters once things have settled.
import { shownDoc } from "../targetView";
import { useEffect, useRef } from "react";
import { Compositor, type Chrome } from "../gl/compositor";
import { describe as describeTarget, isTextEntry } from "../input/keys";
import { onFrame, onMessage, send } from "../net/socket";
import type { Doc, Layer, Region } from "../protocol";
import { fitView, plan, RequestLedger, wantedRegion, type View } from "../render/scheduler";
import { newGestureId, selectedLayer, useApp, type Brush } from "../state/store";


function cssColour(name: string): [number, number, number] {
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color.match(/[\d.]+/g)!.slice(0, 3).map((v) => Number(v) / 255);
  probe.remove();
  return rgb as [number, number, number];
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function currentView(): View {
  const { viewport, viewSize } = useApp.getState();
  return { ...viewport, width: viewSize.width, height: viewSize.height, dpr: window.devicePixelRatio || 1 };
}

/** A brush stroke being drawn (or sent and not painted yet), in document coordinates. */
type Stroke = Brush & { id: string; points: [number, number][]; done: boolean };

function drawOverlay(canvas: HTMLCanvasElement, doc: Doc, view: View, selected: Layer | null, paint: { stroke: Stroke | null; hover: [number, number] | null; brush: Brush | null }): void {
  const ctx = canvas.getContext("2d")!;
  const dpr = view.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, view.width, view.height);
  const aspect = doc.canvas.width_px / doc.canvas.height_px;
  const toScreen = (x: number, y: number): [number, number] => [view.width / 2 + (x - view.cx) * view.zoom, view.height / 2 + (y - view.cy) * view.zoom];
  const [left, top] = toScreen(-aspect, -1);
  const [right, bottom] = toScreen(aspect, 1);

  // print crop marks at the corners of the document
  ctx.strokeStyle = cssVar("--c-ink-dim");
  ctx.lineWidth = 1;
  const gap = 6;
  const len = 14;
  ctx.beginPath();
  for (const [x, sx] of [[left, -1], [right, 1]] as const) {
    for (const [y, sy] of [[top, -1], [bottom, 1]] as const) {
      ctx.moveTo(Math.round(x) + 0.5, y + sy * gap);
      ctx.lineTo(Math.round(x) + 0.5, y + sy * (gap + len));
      ctx.moveTo(x + sx * gap, Math.round(y) + 0.5);
      ctx.lineTo(x + sx * (gap + len), Math.round(y) + 0.5);
    }
  }
  ctx.stroke();

  // physical size along the bottom edge, like a print ruler
  const c = doc.canvas;
  const inches = (px: number) => (px / c.dpi).toFixed(px / c.dpi >= 10 ? 1 : 2).replace(/\.?0+$/, "");
  ctx.fillStyle = cssVar("--c-ink-dim");
  ctx.font = `500 11px ${cssVar("--font-ui")}`;
  ctx.textBaseline = "top";
  ctx.fillText(`${inches(c.width_px)} × ${inches(c.height_px)} in at ${c.dpi} dpi    ${c.width_px} × ${c.height_px} px`, left, bottom + gap + len + 4);

  const { stroke, hover, brush } = paint;
  if (stroke) {
    // a stand-in for the stroke until the engine has painted it
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    const width = Math.max(1, stroke.size * view.zoom);
    ctx.filter = stroke.feather > 0.02 ? `blur(${(stroke.feather * width) / 6}px)` : "none";
    ctx.globalAlpha = 0.25 + 0.45 * stroke.opacity;
    ctx.strokeStyle = stroke.on === "layer" && !stroke.erase ? stroke.colour : cssVar(stroke.erase ? "--c-accent" : "--c-ink");
    ctx.lineWidth = width * (1 - stroke.feather * 0.4);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    stroke.points.forEach(([x, y], i) => {
      const [sx, sy] = toScreen(x, y);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    if (stroke.points.length === 1) ctx.lineTo(...toScreen(stroke.points[0][0] + 1e-4, stroke.points[0][1]));
    ctx.stroke();
    ctx.restore();
  }
  if (brush && hover) {
    // the brush: its full size, and inside it where the feathering starts
    const [hx, hy] = toScreen(hover[0], hover[1]);
    const r = (brush.size / 2) * view.zoom;
    ctx.lineWidth = 1;
    ctx.strokeStyle = cssVar("--c-ink");
    ctx.beginPath();
    ctx.arc(hx, hy, Math.max(1.5, r), 0, Math.PI * 2);
    ctx.stroke();
    if (brush.feather > 0.05 && r * (1 - brush.feather) > 2) {
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(hx, hy, r * (1 - brush.feather), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (selected && !brush) {
    // the layer's origin: the point it rotates and scales about
    const [ox, oy] = toScreen(selected.transform.tx, selected.transform.ty);
    const r = 7;
    ctx.strokeStyle = cssVar("--c-accent");
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.moveTo(ox - r - 4, oy);
    ctx.lineTo(ox + r + 4, oy);
    ctx.moveTo(ox, oy - r - 4);
    ctx.lineTo(ox, oy + r + 4);
    const a = selected.transform.rotation;
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(a) * 28, oy + Math.sin(a) * 28);
    ctx.stroke();
  }
}

export function CanvasView() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current!;
    const glCanvas = glRef.current!;
    const overlay = overlayRef.current!;
    let compositor: Compositor;
    try {
      compositor = new Compositor(glCanvas);
    } catch (error) {
      useApp.getState().notify(`The canvas could not start: ${(error as Error).message}`, "error");
      return;
    }
    let chrome: Chrome = { well: cssColour("--c-well"), checkA: cssColour("--c-check-a"), checkB: cssColour("--c-check-b") };
    const ledger = new RequestLedger();
    let dirty = true;
    let stroke: Stroke | null = null;
    let hover: [number, number] | null = null;
    let strokeTimer = 0;
    let frameHandle = 0;
    let pumpTimer = 0;

    const invalidate = () => {
      dirty = true;
      if (!frameHandle) frameHandle = requestAnimationFrame(paint);
    };

    const paint = () => {
      frameHandle = 0;
      if (!dirty) return;
      dirty = false;
      const state = useApp.getState();
      if (!state.doc || state.viewSize.width === 0) return;
      const view = currentView();
      const layer = selectedLayer(state);
      compositor.maskOnly = state.maskView && state.doc.layers.some((l) => l.id === state.maskView) ? state.maskView : null;
      compositor.draw(compositor.maskOnly ? state.doc : shownDoc(state.doc, state.targetView), view, chrome);
      const brush = state.tool === "brush" && layer ? state.brush : null;
      drawOverlay(overlay, state.doc, view, layer, { stroke, hover, brush });
    };

    // Ask the engine for whatever is missing, but only once drags and zooms have gone quiet.
    const pump = () => {
      window.clearTimeout(pumpTimer);
      const state = useApp.getState();
      if (!state.doc || state.viewSize.width === 0 || state.gestures > 0) return;
      const wait = state.settleAt - Date.now();
      if (wait > 0) {
        pumpTimer = window.setTimeout(pump, wait + 2);
        return;
      }
      const view = currentView();
      const region = wantedRegion(state.doc, view);
      if (!region) return;
      const regionKey = JSON.stringify(region);
      compositor.prune(state.doc);
      ledger.keep(new Set(state.doc.layers.map((l) => l.id)));
      const needed = plan({ doc: state.doc, renderKeys: state.renderKeys, maskKeys: state.maskKeys, view, ...compositor.cached() });
      const request = (id: string, kind: "layer" | "mask", key: string) => {
        const req = ledger.want(`${kind}:${id}`, key, regionKey);
        if (req !== null) send({ type: "render", layer: id, kind, region, req });
      };
      needed.layers.forEach((id) => request(id, "layer", state.renderKeys[id]));
      needed.masks.forEach((id) => request(id, "mask", state.maskKeys[id]!));
    };

    const offLayer = onFrame("layer", (frame) => {
      if (!ledger.accepts(`layer:${frame.header.layer}`, frame.header.req, frame.header.final)) return; // superseded
      compositor.setLayerFrame(frame);
      if (stroke?.done && stroke.id === frame.header.layer) stroke = null; // the real paint has arrived
      invalidate();
    });
    const offNone = onMessage((message) => {
      if (message.type === "render_none" && message.kind !== "thumb") ledger.settle(`${message.kind}:${message.layer}`, message.req);
    });
    const offMask = onFrame("mask", (frame) => {
      if (!ledger.accepts(`mask:${frame.header.layer}`, frame.header.req, frame.header.final)) return;
      compositor.setMaskFrame(frame);
      if (stroke?.done && stroke.id === frame.header.layer) stroke = null;
      invalidate();
    });

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      for (const canvas of [glCanvas, overlay]) {
        canvas.width = Math.max(1, Math.round(rect.width * dpr));
        canvas.height = Math.max(1, Math.round(rect.height * dpr));
      }
      useApp.getState().setViewSize(rect.width, rect.height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    resize();

    const unsubscribe = useApp.subscribe((state, previous) => {
      if (state.tool !== previous.tool || state.brush !== previous.brush || state.maskView !== previous.maskView) {
        wrap.style.cursor = state.tool === "brush" ? "crosshair" : "";
        invalidate();
      }
      if (state.doc && state.needsFit && state.viewSize.width > 0) {
        state.setViewport(fitView(state.doc, state.viewSize.width, state.viewSize.height));
        return;
      }
      if (state.connected && !previous.connected) ledger.clear(); // nothing asked before the drop will be answered
      if (state.theme !== previous.theme) {
        requestAnimationFrame(() => {
          chrome = { well: cssColour("--c-well"), checkA: cssColour("--c-check-a"), checkB: cssColour("--c-check-b") };
          invalidate();
        });
      }
      invalidate();
      pump();
    });

    // ---------------------------------------------------------------- tools
    const toDoc = (event: PointerEvent | WheelEvent): [number, number] => {
      const rect = wrap.getBoundingClientRect();
      const { viewport } = useApp.getState();
      return [viewport.cx + (event.clientX - rect.left - rect.width / 2) / viewport.zoom, viewport.cy + (event.clientY - rect.top - rect.height / 2) / viewport.zoom];
    };

    let drag: null | { kind: "pan" | "move" | "rotate" | "scale" | "brush"; startX: number; startY: number; start: any; gesture: string; id?: string } = null;
    let spaceHeld = false;

    const onPointerDown = (event: PointerEvent) => {
      const state = useApp.getState();
      if (!state.doc) return;
      const layer = selectedLayer(state);
      const panning = state.tool === "hand" || event.button === 1 || spaceHeld;
      if (event.button !== 0 && !panning) return;
      wrap.setPointerCapture(event.pointerId);
      event.preventDefault();
      if (panning || !layer) {
        drag = { kind: "pan", startX: event.clientX, startY: event.clientY, start: { ...state.viewport }, gesture: "" };
      } else if (state.tool === "brush") {
        const [x, y] = toDoc(event);
        window.clearTimeout(strokeTimer);
        // CPPN layers have no pixels of their own to paint: the brush works on their mask
        stroke = { ...state.brush, on: layer.kind === "cppn" ? "mask" : state.brush.on, id: layer.id, points: [[x, y]], done: false };
        drag = { kind: "brush", startX: x, startY: y, start: null, gesture: "", id: layer.id };
        invalidate();
      } else {
        const [x, y] = toDoc(event);
        drag = { kind: state.tool as "move" | "rotate" | "scale", startX: x, startY: y, start: { ...layer.transform }, gesture: newGestureId(), id: layer.id };
      }
      state.beginGesture();
    };

    const onPointerMove = (event: PointerEvent) => {
      const state = useApp.getState();
      if (state.tool === "brush") {
        hover = toDoc(event);
        invalidate();
      }
      if (!drag) return;
      if (drag.kind === "brush") {
        if (!stroke) return;
        const last = stroke.points[stroke.points.length - 1];
        if (Math.hypot(hover![0] - last[0], hover![1] - last[1]) >= stroke.size / 12) stroke.points.push(hover!);
        return;
      }
      if (drag.kind === "pan") {
        const v = drag.start;
        state.setViewport({ zoom: v.zoom, cx: v.cx - (event.clientX - drag.startX) / v.zoom, cy: v.cy - (event.clientY - drag.startY) / v.zoom });
        return;
      }
      const [x, y] = toDoc(event);
      const t = drag.start;
      let transform: Partial<Layer["transform"]>;
      if (drag.kind === "move") {
        transform = { tx: t.tx + (x - drag.startX), ty: t.ty + (y - drag.startY) };
      } else if (drag.kind === "rotate") {
        const from = Math.atan2(drag.startY - t.ty, drag.startX - t.tx);
        let rotation = t.rotation + Math.atan2(y - t.ty, x - t.tx) - from;
        if (event.shiftKey) rotation = Math.round(rotation / (Math.PI / 12)) * (Math.PI / 12);
        transform = { rotation };
      } else {
        const from = Math.hypot(drag.startX - t.tx, drag.startY - t.ty) || 1e-6;
        transform = { scale: Math.max(0.01, (t.scale * Math.hypot(x - t.tx, y - t.ty)) / from) };
      }
      state.sendCmd({ op: "set_layer", id: drag.id!, props: { transform } }, drag.gesture);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!drag) return;
      if (drag.kind === "brush" && stroke && !stroke.done) {
        const s = stroke;
        s.done = true; // stays on screen until the engine's version arrives
        useApp.getState().sendCmd({ op: "paint", id: s.id, on: s.on, points: s.points, size: s.size, feather: s.feather, opacity: s.opacity, erase: s.erase, colour: s.colour });
        strokeTimer = window.setTimeout(() => {
          stroke = null;
          invalidate();
        }, 2500);
      }
      drag = null;
      wrap.releasePointerCapture(event.pointerId);
      useApp.getState().endGesture();
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const state = useApp.getState();
      const [x, y] = toDoc(event);
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015));
      const zoom = Math.min(2e5, Math.max(5, state.viewport.zoom * factor));
      const k = state.viewport.zoom / zoom;
      // keep the document point under the cursor where it is
      state.setViewport({ zoom, cx: x - (x - state.viewport.cx) * k, cy: y - (y - state.viewport.cy) * k });
    };

    const onKey = (event: KeyboardEvent) => {
      const focused = describeTarget(event.target);
      if (event.code !== "Space" || (focused && isTextEntry(focused))) return;
      spaceHeld = event.type === "keydown";
      event.preventDefault(); // otherwise releasing Space clicks whichever button was used last
    };
    const onBlur = () => {
      spaceHeld = false;
    };

    wrap.addEventListener("pointerdown", onPointerDown);
    wrap.addEventListener("pointermove", onPointerMove);
    wrap.addEventListener("pointerup", onPointerUp);
    wrap.addEventListener("pointercancel", onPointerUp);
    const onLeave = () => {
      hover = null;
      invalidate();
    };
    wrap.addEventListener("pointerleave", onLeave);
    wrap.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);

    // For checking the WebGL composite against the engine's (see README: parity check).
    (window as any).__cppn = {
      compositor,
      readComposite: (region: Region) => compositor.readComposite(useApp.getState().doc!, region),
      requestedCount: () => ledger.sent,
      store: useApp,
    };

    invalidate();
    pump();
    return () => {
      offLayer();
      offMask();
      unsubscribe();
      observer.disconnect();
      window.clearTimeout(pumpTimer);
      cancelAnimationFrame(frameHandle);
      wrap.removeEventListener("pointerdown", onPointerDown);
      wrap.removeEventListener("pointermove", onPointerMove);
      wrap.removeEventListener("pointerup", onPointerUp);
      wrap.removeEventListener("pointercancel", onPointerUp);
      wrap.removeEventListener("pointerleave", onLeave);
      window.clearTimeout(strokeTimer);
      wrap.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
      offNone();
    };
  }, []);

  const tool = useApp((s) => s.tool);
  return (
    <div ref={wrapRef} className="canvas-view" data-tool={tool}>
      <canvas ref={glRef} className="canvas-gl" />
      <canvas ref={overlayRef} className="canvas-overlay" />
    </div>
  );
}
