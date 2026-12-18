// The Train tab's way to the learning rates set by column, neuron or weight: a button that opens the
// weights drawer's gradient view, where the wheel sets them, and a marker wherever they are customised.
import type { CPPNLayer } from "../protocol";
import { helpAttrs } from "../kit/help";
import { useApp } from "../state/store";
import { Button } from "./controls";
import { CloseIcon, RateIcon } from "./icons";

export function RatesMark({ layer }: { layer: CPPNLayer }) {
  const rates = layer.train?.rates ?? [];
  if (!rates.length) return null;
  const frozen = rates.filter((e) => e.frozen).length;
  return (
    <span className="rates-chip" {...helpAttrs("Custom learning rates", `${rates.length} set by column, neuron or weight${frozen ? `, ${frozen} frozen` : ""}.`)}>
      <RateIcon /> {rates.length} custom
    </span>
  );
}

export function RatesLink({ layer }: { layer: CPPNLayer }) {
  const setMode = useApp((s) => s.setWeightsMode);
  const setOpen = useApp((s) => s.setWeightsOpen);
  const open = () => {
    setMode("g");
    setOpen(true);
  };
  const sendCmd = useApp((s) => s.sendCmd);
  const rates = layer.train?.rates ?? [];
  return (
    <div className="row rates-row">
      <Button onClick={open} help="Opens the gradients under the canvas, where each column, neuron and weight can train at its own rate.">
        <RateIcon /> Rates by layer
      </Button>
      {rates.length > 0 && (
        <Button onClick={() => sendCmd({ op: "reset_rates", id: layer.id })} help="Every column, neuron and weight back to the layer's rate, none frozen. Undo brings them back.">
          <CloseIcon /> Reset rates
        </Button>
      )}
    </div>
  );
}
