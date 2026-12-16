// The fx marker in the layer list: click turns a layer's effects on or off, right-click resets them to on.
import { describe, expect, it } from "vitest";
import type { Command, Layer } from "../protocol";
import { fxMarkerProps } from "./LayersPanel";

const event = () => ({ preventDefault: () => {}, stopPropagation: () => {} }) as never;

describe("the fx marker", () => {
  it("toggles on click and resets to on with a right-click", () => {
    const sent: Command[] = [];
    const off = { id: "a", effects_on: false } as Layer;
    const props = fxMarkerProps(off, (c) => sent.push(c));
    props.onClick!(event());
    props.onContextMenu!(event());
    expect(sent).toEqual([
      { op: "set_layer", id: "a", props: { effects_on: true } },
      { op: "set_layer", id: "a", props: { effects_on: true } },
    ]);
    const on = fxMarkerProps({ id: "a", effects_on: true } as Layer, (c) => sent.push(c));
    on.onClick!(event());
    expect(sent[2]).toEqual({ op: "set_layer", id: "a", props: { effects_on: false } });
  });

  it("explains itself in the help bar, right-click included", () => {
    const props = fxMarkerProps({ id: "a", effects_on: true } as Layer, () => {}) as Record<string, unknown>;
    expect(props["data-help"]).toBeTruthy();
    expect(String(props["data-help-keys"])).toMatch(/right-click/i);
    expect(props.title).toBeUndefined();
  });
});
