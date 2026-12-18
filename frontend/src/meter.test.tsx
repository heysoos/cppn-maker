// A meter must look like a control at any value: its track is always drawn, and a tick marks
// where right-click puts it back (docs/ui-style.md, "Every control looks like one").
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Pair, Slider } from "./components/controls";

const meter = (more: { value: number; resetTo?: number; min?: number }) => renderToStaticMarkup(<Slider label="Noise" min={more.min ?? 0} max={1} onChange={() => {}} {...more} />);

describe("a meter", () => {
  it("marks its default with a tick where right-click resets it", () => {
    const html = meter({ value: 0, resetTo: 0.25 });
    expect(html).toContain("data-default");
    expect(html).toContain("--d:0.2500");
  });

  it("draws no tick when it has no default", () => {
    expect(meter({ value: 0 })).not.toContain("data-default");
  });
});

describe("a pair of meters", () => {
  it("sits side by side in one row", () => {
    expect(renderToStaticMarkup(<Pair><i /><b /></Pair>)).toContain('class="meter-pair"');
  });
});
