// Every kit control and every registered setting on one page: open the app with ?kit.
// Use it to check a new control or setting against the others before putting it in a tab.
import { useState } from "react";
import { ANCHOR_HELP, CATEGORIES } from "../settings/objectives";
import { ALL_SETTINGS } from "../settings/registry";
import type { SettingSpec } from "../settings/spec";
import { AnchorIcon, CategoryLegend } from "./bits";
import { Block, Card } from "./Card";
import { Choice } from "./Choice";
import { HoverScope } from "./HoverScope";
import { Setting } from "./Setting";
import { Button, Section } from "../components/controls";

function SpecRow({ spec }: { spec: SettingSpec }) {
  const [value, setValue] = useState<unknown>(spec.default);
  return <Setting spec={spec as never} value={value as never} onChange={(v: unknown) => setValue(v)} />;
}

export function Gallery() {
  const [open, setOpen] = useState(true);
  const [multi, setMulti] = useState<string[]>(["r", "g"]);
  return (
    <div className="kit-gallery">
      <div className="properties kit-gallery-panel">
        <HoverScope bodyClass="tab-body">
          <Section title="Cards">
            {Object.entries(CATEGORIES).map(([k, c], i) => (
              <Card key={k} title={c.label} dot={c.colour} thumb="var(--checker)" badge={i === 0 ? <AnchorIcon /> : undefined} bar={0.2 + i * 0.2} value={String(i + 1)} open={open && i === 0} onToggle={() => setOpen((o) => !o)} help={c.help} link={`cat:${k}`}>
                <p className="hint">A card folds to one line; its settings go inside.</p>
              </Card>
            ))}
            <CategoryLegend />
            <p className="hint">{ANCHOR_HELP}</p>
          </Section>
          <Section title="Chips that toggle">
            <Block label="Trains" help="Several can be on at once.">
              <Choice
                options={["r", "g", "b", "a"].map((c) => ({ value: c, label: c.toUpperCase(), swatch: `var(--c-chan-${c})`, link: `cat:pixels` }))}
                value={multi}
                onPick={(v) => setMulti((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]))}
              />
            </Block>
            <Button onClick={() => undefined} help="A plain button: an action, not a setting.">
              A button
            </Button>
          </Section>
          {Object.entries(ALL_SETTINGS).map(([group, specs]) => (
            <Section key={group} title={`Settings: ${group}`}>
              {Object.entries(specs).map(([key, spec]) => (
                <SpecRow key={key} spec={spec} />
              ))}
            </Section>
          ))}
        </HoverScope>
      </div>
    </div>
  );
}
