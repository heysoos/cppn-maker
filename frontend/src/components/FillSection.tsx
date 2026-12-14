// What a fill layer is filled with: one colour, or a gradient of several.
import type { CSSProperties } from "react";
import { joinColour, splitColour, stopsCss, type Stop } from "../fill";
import type { Command, FillLayer } from "../protocol";
import { useApp } from "../state/store";
import { Button, IconButton, NumberField, Section, Segmented } from "./controls";
import { TrashIcon } from "./icons";

type FillProps = Extract<Command, { op: "set_fill" }>["props"];

/** A colour swatch with how opaque the colour is beside it. */
function Colour({ colour, what, onChange }: { colour: string; what: string; onChange: (colour: string, gesture?: string) => void }) {
  const { rgb, alpha } = splitColour(colour);
  return (
    <>
      <input type="color" className="swatch" value={rgb} onChange={(e) => onChange(joinColour(e.target.value, alpha), `fill-${what}`)} aria-label={what} title={what} />
      <span title="Opacity of this colour">
        <NumberField value={alpha * 100} digits={0} suffix="%" resetTo={100} onCommit={(p) => onChange(joinColour(rgb, p / 100))} />
      </span>
    </>
  );
}

export function FillSection({ layer }: { layer: FillLayer }) {
  const sendCmd = useApp((s) => s.sendCmd);
  const set = (props: FillProps, gesture?: string) => sendCmd({ op: "set_fill", id: layer.id, props }, gesture);
  const stops = layer.stops;
  const setStop = (i: number, stop: Stop, gesture?: string) => set({ stops: stops.map((old, j) => (j === i ? stop : old)) }, gesture && `${gesture}-${layer.id}-${i}`);

  return (
    <Section title="Fill">
      <Segmented
        value={layer.fill}
        options={[
          { value: "solid", label: "Solid" },
          { value: "linear", label: "Linear" },
          { value: "radial", label: "Radial" },
        ]}
        onChange={(fill) => set({ fill })}
      />
      {layer.fill === "solid" ? (
        <div className="gradient">
          <div className="row fill-head" aria-hidden>
            <span />
            <span>Opacity</span>
          </div>
          <div className="row">
            <Colour colour={layer.color} what="Fill colour" onChange={(color, g) => set({ color }, g && `${g}-${layer.id}`)} />
          </div>
        </div>
      ) : (
        <div className="gradient">
          <div className="gradient-bar fill-bar" style={{ "--fill": stopsCss(stops) } as CSSProperties} />
          <div className="row fill-head" aria-hidden>
            <span />
            <span>Opacity</span>
            <span>Position</span>
          </div>
          {stops.map(([pos, colour], i) => (
            <div className="row" key={i}>
              <Colour colour={colour} what={`Colour ${i + 1}`} onChange={(c, g) => setStop(i, [pos, c], g)} />
              <span title="Where this colour sits along the gradient">
                <NumberField value={pos * 100} digits={0} suffix="%" onCommit={(p) => setStop(i, [Math.min(1, Math.max(0, p / 100)), colour])} />
              </span>
              <IconButton title="Remove this colour" disabled={stops.length <= 2} onClick={() => set({ stops: stops.filter((_, j) => j !== i) })}>
                <TrashIcon />
              </IconButton>
            </div>
          ))}
          <div className="row">
            <Button onClick={() => set({ stops: [...stops, [1, stops[stops.length - 1][1]]] })}>Add a colour</Button>
            <Button onClick={() => set({ stops: stops.map(([pos, colour]): Stop => [1 - pos, colour]) })} title="Swap the direction of the gradient">
              Reverse
            </Button>
          </div>
          <p className="hint">
            {layer.fill === "linear" ? "Runs left to right across the canvas." : "Spreads from the layer's centre to the canvas's top and bottom edges."} Move, rotate and scale the layer to place it.
          </p>
        </div>
      )}
    </Section>
  );
}
