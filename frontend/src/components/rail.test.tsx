import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Section } from "./controls";
import { RailArchIcon, RailGoalsIcon, RailInputsIcon, RailLearningIcon, RailSamplingIcon, RailWarmupIcon, RailWeightsIcon } from "./icons";
import { Rail } from "./Rail";
import { escClosesEditor } from "./EquationWindow";

describe("the section rail", () => {
  const html = renderToStaticMarkup(
    <Rail
      tab="train"
      first="B"
      pinned={<p>pinned</p>}
      items={[
        { name: "A", icon: <i />, content: <p>content-a</p> },
        { name: "B", label: "Bee", icon: <i />, content: <p>content-b</p> },
      ]}
    />,
  );
  it("marks the chosen section, once", () => {
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-selected="true"[^>]*>.*?Bee/);
  });
  it("shows only the chosen section, below what is pinned", () => {
    expect(html).toContain("content-b");
    expect(html).not.toContain("content-a");
    expect(html.indexOf("pinned")).toBeLessThan(html.indexOf("content-b"));
  });
  it("is a vertical tab list", () => {
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-orientation="vertical"');
  });
});

describe("a section on the rail", () => {
  it("has a plain heading and does not fold", () => {
    const html = renderToStaticMarkup(<Section fixed title="Inputs" actions={<b>act</b>}>x</Section>);
    expect(html).toContain("<h3>Inputs</h3>");
    expect(html).not.toContain("section-fold");
    expect(html).toContain("act");
    expect(html).toContain("x");
  });
});

describe("rail icons", () => {
  it("draw", () => {
    for (const Icon of [RailInputsIcon, RailArchIcon, RailWeightsIcon, RailGoalsIcon, RailLearningIcon, RailWarmupIcon, RailSamplingIcon]) {
      expect(renderToStaticMarkup(<Icon />)).toContain("<svg");
    }
  });
});

describe("the equation editor's functions", () => {
  it("lists the names and functions to insert", async () => {
    const { ExprPalette } = await import("./InputsEditor");
    const html = renderToStaticMarkup(<ExprPalette onInsert={() => {}} />);
    expect(html).toContain("expr-palette");
    expect(html).toContain(">sin<");
    expect(html).toContain(">smoothstep<");
  });
});

describe("Esc in the equation editor", () => {
  const el = (selector: string | null) => ({ matches: (s: string) => selector !== null && s.split(",").some((one) => one.trim() === selector) });
  it("closes it from a formula field or the window itself", () => {
    expect(escClosesEditor(el("input.input-text"), false)).toBe(true);
    expect(escClosesEditor(el(null), false)).toBe(true);
  });
  it("leaves it to a number being typed, which Esc puts back", () => {
    expect(escClosesEditor(el("input"), false)).toBe(false);
  });
  it("leaves it to a confirm asked over the window", () => {
    expect(escClosesEditor(el(null), true)).toBe(false);
  });
});

describe("the rail's buttons", () => {
  it("say what they open in the help bar, not a tooltip", () => {
    const html = renderToStaticMarkup(<Rail tab="network" first="A" items={[{ name: "Architecture", label: "Arch.", icon: <i />, content: <p /> }]} />);
    expect(html).not.toContain("title=");
    expect(html).toContain('data-help-name="Architecture"');
  });
});
