// One place per fact (docs/ui-style.md): a setting alone under a heading of the same name does not
// repeat the name as its own label.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Setting } from "./kit/Setting";
import { NETWORK } from "./settings/network";

const output = (bare?: boolean) => renderToStaticMarkup(<Setting spec={NETWORK.output} value="rgb" bare={bare} onChange={() => {}} />);

describe("a setting under its own heading", () => {
  it("labels itself when it stands among others", () => {
    expect(output()).toContain("kit-label");
  });

  it("drops its label when bare, and keeps its help", () => {
    expect(output(true)).not.toContain("kit-label");
    expect(output(true)).toContain(NETWORK.output.help.slice(0, 18));
  });
});
