import { describe, expect, it } from "vitest";
import { fillCommand, selectionFromDrag } from "./selection";

describe("marquee", () => {
  it("spans the drag, any way round", () => {
    expect(selectionFromDrag([0.5, 0.4], [-0.5, -0.2], "rect", false, false)).toEqual({ shape: "rect", box: [-0.5, -0.2, 0.5, 0.4] });
  });

  it("Shift makes it square, Alt draws it from the centre out", () => {
    expect(selectionFromDrag([0, 0], [0.4, 0.2], "ellipse", true, false)).toEqual({ shape: "ellipse", box: [0, 0, 0.4, 0.4] });
    expect(selectionFromDrag([0, 0], [0.4, 0.2], "rect", false, true)).toEqual({ shape: "rect", box: [-0.4, -0.2, 0.4, 0.2] });
  });

  it("a click with no drag selects nothing", () => {
    expect(selectionFromDrag([0.1, 0.1], [0.1, 0.1001], "rect", false, false)).toBeNull();
  });
});

describe("fill", () => {
  const fill = { mode: "linear" as const, opacity: 0.5 };
  it("a click fills with the colour, a drag lays the gradient from the first colour to the second", () => {
    const click = fillCommand("a", "layer", fill, "#ff0000", "#0000ff", [0, 0], [0, 0.001], null);
    expect(click).toEqual({ op: "fill", id: "a", on: "layer", colour: "#ff0000", opacity: 0.5 });
    const drag = fillCommand("a", "mask", fill, "#ff0000", "#0000ff", [0, 0], [1, 0], { shape: "rect", box: [0, 0, 1, 1] });
    expect(drag).toEqual({
      op: "fill", id: "a", on: "mask", opacity: 0.5, selection: { shape: "rect", box: [0, 0, 1, 1] },
      gradient: { kind: "linear", from: [0, 0], to: [1, 0], stops: [[0, "#ff0000"], [1, "#0000ff"]] },
    });
  });

  it("in Colour mode a drag still fills with one colour", () => {
    expect(fillCommand("a", "layer", { mode: "colour", opacity: 1 }, "#ff0000", "#0000ff", [0, 0], [1, 0], null)).toMatchObject({ colour: "#ff0000" });
  });
});
