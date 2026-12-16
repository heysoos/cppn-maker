// Every entry in + Goal's Other row has its picture: a missing one left the menu unable to open.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OTHER_GOALS } from "../settings/objectives";
import { OTHER_ICONS } from "./TrainTab";

describe("+ Goal's other goals", () => {
  it("each have an icon", () => {
    expect(OTHER_ICONS.length).toBe(OTHER_GOALS.length);
    for (const Icon of OTHER_ICONS) expect(renderToStaticMarkup(<Icon />)).toContain("<svg");
  });
});
