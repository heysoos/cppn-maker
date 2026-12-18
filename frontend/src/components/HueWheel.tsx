// The hue and saturation wheel: around is hue (where red ends up), out from the centre saturation.
import { useRef, useState } from "react";
import { helpAttrs } from "../kit";
import { newGestureId } from "../state/store";

const HELP_WHEEL =
  "Around the wheel is hue: where red ends up. Out from the centre is saturation: the centre is grey (−100), the dashed ring is unchanged (0), the edge is more vivid (+100). Same as the two sliders. Right-click resets both.";

export function HueWheel({
  hue,
  saturation,
  onChange,
}: {
  hue: number;
  saturation: number;
  onChange: (
    p: { hue?: number; saturation?: number },
    gesture?: string,
  ) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const gesture = useRef("");
  const [local, setLocal] = useState<{
    hue: number;
    saturation: number;
  } | null>(null);
  const h = local?.hue ?? hue;
  const s = local?.saturation ?? saturation;
  const at = (ev: React.PointerEvent) => {
    const r = el.current!.getBoundingClientRect();
    const dx = ev.clientX - r.left - r.width / 2;
    const dy = ev.clientY - r.top - r.height / 2;
    const v = {
      hue: Math.round((Math.atan2(dy, dx) * 180) / Math.PI),
      saturation:
        Math.round(
          Math.min(
            1,
            Math.max(-1, (Math.hypot(dx, dy) / (r.width / 2)) * 2 - 1),
          ) * 100,
        ) / 100,
    };
    setLocal(v);
    onChange(v, gesture.current);
  };
  const angle = (h * Math.PI) / 180;
  const radius = ((s + 1) / 2) * 50;
  return (
    <div
      ref={el}
      className="kit-wheel"
      data-link="col:h"
      data-link-also="col:s"
      {...helpAttrs("Hue and saturation", HELP_WHEEL)}
      onPointerDown={(ev) => {
        if (ev.button !== 0) return;
        gesture.current = newGestureId();
        el.current!.setPointerCapture(ev.pointerId);
        at(ev);
      }}
      onPointerMove={(ev) =>
        el.current!.hasPointerCapture(ev.pointerId) && at(ev)
      }
      onPointerUp={() => setLocal(null)}
      onPointerCancel={() => setLocal(null)}
      onContextMenu={(ev) => {
        ev.preventDefault();
        onChange({ hue: 0, saturation: 0 }, newGestureId());
      }}
    >
      <span className="kit-wheel-ring" />
      <span
        className="kit-wheel-mark"
        style={{
          left: `${50 + Math.cos(angle) * radius}%`,
          top: `${50 + Math.sin(angle) * radius}%`,
        }}
      />
    </div>
  );
}
