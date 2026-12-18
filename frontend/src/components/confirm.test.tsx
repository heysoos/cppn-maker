import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConfirmBox } from "./Dialogs";

describe("the confirm dialog", () => {
  it("offers Cancel and the action, nothing vaguer", () => {
    const html = renderToStaticMarkup(<ConfirmBox confirm={{ title: "Reroll this layer?", text: "t", ok: "Reroll", resolve: () => {} }} />);
    expect(html).toContain(">Cancel<");
    expect(html).toContain(">Reroll<");
    expect(html).not.toContain("Keep working");
  });
});
