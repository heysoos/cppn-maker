// The layer stack, top layer first. Everything here except adding a layer is instant: it only
// changes how cached rasters are composited.
import { useEffect, useRef, useState } from "react";
import { chooseImages, onFrame, send } from "../net/socket";
import type { Layer } from "../protocol";
import { canvasRect } from "../render/scheduler";
import { newGestureId, useApp } from "../state/store";
import { IconButton, pretty, Segmented, Select } from "./controls";
import { BrushIcon, CopyIcon, EyeIcon, ImageIcon, MaskIcon, PlusIcon, TargetIcon, TrashIcon } from "./icons";

const THUMB = 40;
let thumbReq = 1_000_000;

function Thumb({ layer }: { layer: Layer }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = useApp((s) => s.renderKeys[layer.id]);
  const busy = useApp((s) => s.gestures > 0);
  const doc = useApp((s) => s.doc);
  const aspect = doc ? doc.canvas.width_px / doc.canvas.height_px : 1;
  const width = aspect >= 1 ? THUMB : Math.max(8, Math.round(THUMB * aspect));
  const height = aspect >= 1 ? Math.max(8, Math.round(THUMB / aspect)) : THUMB;

  useEffect(() => {
    if (!doc || !key || busy) return;
    const req = ++thumbReq;
    const off = onFrame("thumb", (frame) => {
      if (frame.header.req !== req || !ref.current) return;
      const ctx = ref.current.getContext("2d")!;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(frame.pixels), frame.header.width, frame.header.height), 0, 0);
    });
    // wait for the big render to go first; thumbnails are the least urgent thing on screen
    const timer = window.setTimeout(() => send({ type: "render", layer: layer.id, kind: "thumb", region: { ...canvasRect(doc), width, height }, req }), 300);
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [key, busy, width, height]); // eslint-disable-line react-hooks/exhaustive-deps

  return <canvas ref={ref} className="layer-thumb" width={width} height={height} />;
}

/** The right-click menu of a layer row. */
function RowMenu({ layer, index, at, onClose }: { layer: Layer; index: number; at: { x: number; y: number }; onClose: () => void }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const setTool = useApp((s) => s.setTool);
  const setBrush = useApp((s) => s.setBrush);
  const maskView = useApp((s) => s.maskView);
  const setMaskView = useApp((s) => s.setMaskView);
  useEffect(() => {
    const close = () => onClose();
    window.addEventListener("pointerdown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("blur", close);
    };
  }, [onClose]);
  const item = (label: string, action: () => void, disabled = false) => (
    <li role="none">
      <button
        type="button"
        role="menuitem"
        disabled={disabled}
        onClick={() => {
          action();
          onClose();
        }}
      >
        {label}
      </button>
    </li>
  );
  const paintMask = () => {
    setBrush({ on: "mask", erase: true });
    setTool("brush");
  };
  return (
    <ul className="menu-list context-menu" role="menu" style={{ left: at.x, top: at.y }} onPointerDown={(e) => e.stopPropagation()}>
      {item(layer.mask ? "Paint on the mask" : "Add a mask and paint on it", paintMask)}
      {layer.mask && item(maskView === layer.id ? "Back to the picture" : "Show the mask", () => setMaskView(maskView === layer.id ? null : layer.id))}
      {layer.mask && item("Remove the mask", () => sendCmd({ op: "set_mask", id: layer.id, mask: null }))}
      {item("New paint layer above", () => {
        sendCmd({ op: "add_paint", above: layer.id });
        setBrush({ on: "layer", erase: false });
        setTool("brush");
      })}
      {item(layer.mask_below ? "Stop masking the layer below" : "Use as the mask of the layer below", () => sendCmd({ op: "set_layer", id: layer.id, props: { mask_below: !layer.mask_below } }), index === 0 && !layer.mask_below)}
    </ul>
  );
}

function Row({ layer, index }: { layer: Layer; index: number }) {
  const selected = useApp((s) => s.selectedId === layer.id);
  const sendCmd = useApp((s) => s.sendCmd);
  const select = useApp((s) => s.select);
  const setTool = useApp((s) => s.setTool);
  const setBrush = useApp((s) => s.setBrush);
  const maskShown = useApp((s) => s.maskView === layer.id);
  const setMaskView = useApp((s) => s.setMaskView);
  const [renaming, setRenaming] = useState(false);
  const [dropTarget, setDropTarget] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  return (
    <li
      className="layer-row"
      data-selected={selected || undefined}
      data-hidden={!layer.visible || undefined}
      data-target={layer.target || undefined}
      data-mask-below={layer.mask_below || undefined}
      title={layer.mask_below ? "This layer is the mask of the layer below: where it is white the layer below shows, where it is black or empty it is hidden. Alt-click to draw it as a normal layer again." : "Right-click for masks and paint layers. Alt-click makes this layer the mask of the layer below."}
      onClick={(e) => {
        // Alt-click: this layer becomes (or stops being) the mask of the layer below
        if (e.altKey && (index > 0 || layer.mask_below)) sendCmd({ op: "set_layer", id: layer.id, props: { mask_below: !layer.mask_below } });
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        select(layer.id);
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      data-drop={dropTarget || undefined}
      draggable={!renaming}
      onPointerDown={() => select(layer.id)}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/layer", layer.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDropTarget(true);
      }}
      onDragLeave={() => setDropTarget(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDropTarget(false);
        const id = e.dataTransfer.getData("text/layer");
        if (id && id !== layer.id) sendCmd({ op: "move_layer", id, index });
      }}
    >
      <IconButton title={layer.visible ? "Hide layer" : "Show layer"} onClick={() => sendCmd({ op: "set_layer", id: layer.id, props: { visible: !layer.visible } })}>
        <EyeIcon off={!layer.visible} />
      </IconButton>
      <IconButton
        title={layer.target ? "Part of the training target, not of the picture. Click to make it part of the picture again." : "Use as a target: other layers can be trained toward it, and it leaves the picture"}
        active={layer.target}
        onClick={() => sendCmd({ op: "set_layer", id: layer.id, props: { target: !layer.target } })}
      >
        <TargetIcon />
      </IconButton>
      <Thumb layer={layer} />
      <div className="layer-text">
        {renaming ? (
          <input
            className="text layer-rename"
            autoFocus
            defaultValue={layer.name}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setRenaming(false);
              e.stopPropagation();
            }}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (renaming && name && name !== layer.name) sendCmd({ op: "set_layer", id: layer.id, props: { name } });
              setRenaming(false);
            }}
          />
        ) : (
          <span className="layer-name" onDoubleClick={() => setRenaming(true)} title="Double-click to rename">
            {layer.name}
          </span>
        )}
        <span className="layer-meta">
          {layer.mask_below ? "masks the layer below" : `${pretty(layer.blend)}, ${Math.round(layer.opacity * 100)}%`}
        </span>
      </div>
      {layer.mask && (
        <button
          type="button"
          className="icon-button"
          data-active={maskShown || undefined}
          title="This layer has a mask. Click to paint on it; Alt-click to look at the mask itself."
          aria-label="Layer mask"
          onClick={(e) => {
            e.stopPropagation();
            if (e.altKey) return setMaskView(maskShown ? null : layer.id);
            setBrush({ on: "mask", erase: true });
            setTool("brush");
          }}
        >
          <MaskIcon />
        </button>
      )}
      {menu && <RowMenu layer={layer} index={index} at={menu} onClose={() => setMenu(null)} />}
    </li>
  );
}

export function LayersPanel() {
  const doc = useApp((s) => s.doc);
  const selectedId = useApp((s) => s.selectedId);
  const sendCmd = useApp((s) => s.sendCmd);
  const blendModes = useApp((s) => s.blendModes);
  const targetView = useApp((s) => s.targetView);
  const setTargetView = useApp((s) => s.setTargetView);
  const gesture = useRef("");
  if (!doc) return null;
  const selected = doc.layers.find((l) => l.id === selectedId) ?? null;

  /** One layer per chosen image, together one undo step. */
  const addImages = async () => {
    const step = newGestureId();
    for (const asset of await chooseImages()) sendCmd({ op: "add_image", asset: asset.id }, step);
  };

  return (
    <div className="layers">
      <header className="panel-head">
        <h2>Layers</h2>
        <div className="panel-actions">
          <IconButton title="Add a CPPN layer" onClick={() => sendCmd({ op: "add_cppn" })}>
            <PlusIcon />
          </IconButton>
          <IconButton title="Add image layers (choose one or several files, or drop them on the window)" onClick={() => void addImages()}>
            <ImageIcon />
          </IconButton>
          <IconButton
            title="Add a paint layer: an empty layer to draw on with the brush"
            onClick={() => {
              sendCmd({ op: "add_paint", above: selected?.id });
              useApp.getState().setBrush({ on: "layer", erase: false });
              useApp.getState().setTool("brush");
            }}
          >
            <BrushIcon />
          </IconButton>
          <IconButton title="Duplicate layer (Ctrl+D)" disabled={!selected} onClick={() => selected && sendCmd({ op: "duplicate_layer", id: selected.id })}>
            <CopyIcon />
          </IconButton>
          <IconButton title="Delete layer (Delete)" disabled={!selected} onClick={() => selected && sendCmd({ op: "remove_layer", id: selected.id })}>
            <TrashIcon />
          </IconButton>
        </div>
      </header>

      {doc.layers.some((l) => l.target) && (
        <div className="target-view" title="Target layers are what other layers are trained toward. They are never part of the exported picture.">
          <Segmented
            label="Show"
            value={targetView}
            options={[
              { value: "picture", label: "Picture" },
              { value: "both", label: "Both" },
              { value: "target", label: "Target" },
            ]}
            onChange={setTargetView}
          />
        </div>
      )}

      {selected && (
        <div className="blend-bar">
          <Select value={selected.blend} options={blendModes.length ? blendModes : [selected.blend]} onChange={(blend) => sendCmd({ op: "set_layer", id: selected.id, props: { blend } })} />
          <label className="opacity">
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={selected.opacity}
              aria-label="Opacity"
              onPointerDown={() => {
                gesture.current = newGestureId();
              }}
              onChange={(e) => sendCmd({ op: "set_layer", id: selected.id, props: { opacity: Number(e.target.value) } }, gesture.current)}
            />
            <span className="opacity-value">{Math.round(selected.opacity * 100)}%</span>
          </label>
        </div>
      )}

      {doc.layers.length === 0 ? (
        <p className="empty">No layers yet. Add a CPPN layer to start.</p>
      ) : (
        <ul className="layer-list">
          {doc.layers
            .map((layer, index) => ({ layer, index }))
            .reverse()
            .map(({ layer, index }) => (
              <Row key={layer.id} layer={layer} index={index} />
            ))}
        </ul>
      )}
    </div>
  );
}
