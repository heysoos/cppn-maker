// The width an element is drawn at, in CSS pixels. Drawings use it to lay out in real pixels, so
// they fill the panel and their text stays the same size however wide the panel is.
import { useLayoutEffect, useRef, useState } from "react";

export function useWidth<T extends Element>(fallback = 240): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // measured at once too: the observer reports only with the next frame, which a hidden window may not draw
    const style = getComputedStyle(el);
    const now = el.clientWidth - parseFloat(style.paddingLeft || "0") - parseFloat(style.paddingRight || "0");
    if (now > 0) setWidth(Math.max(40, Math.round(now)));
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(40, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}
