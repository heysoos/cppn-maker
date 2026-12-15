import { describe, expect, it } from "vitest";
import { helpAttrs, strayHelp } from "./help";

/** A stand-in for an element: its attributes, and which selectors an ancestor (or itself) matches. */
function el(attrs: Record<string, string>, inside: string[] = []) {
  const self: any = {
    getAttribute: (name: string) => attrs[name] ?? null,
    closest: (selector: string) => (selector === "[data-help]" ? ("data-help" in attrs ? self : null) : inside.includes(selector) ? {} : null),
  };
  return self;
}

describe("help text where no help bar can show it", () => {
  it("is given as a tooltip: the Layers panel's buttons, the top bar, the tools, dialogs", () => {
    const button = el({ "data-help": "Add a CPPN layer" });
    expect(strayHelp(button)).toEqual({ element: button, text: "Add a CPPN layer" });
  });

  it("leads with the control's name when it has one", () => {
    expect(strayHelp(el({ "data-help": "Drag to change.", "data-help-name": "Opacity" }))?.text).toBe("Opacity. Drag to change.");
  });

  it("is left to the help bar inside a panel that has one", () => {
    expect(strayHelp(el({ "data-help": "Add a CPPN layer" }, [".hover-scope"]))).toBeNull();
  });

  it("is nothing for what has no help, or is no element", () => {
    expect(strayHelp(el({}))).toBeNull();
    expect(strayHelp(null)).toBeNull();
    expect(strayHelp({} as any)).toBeNull(); // a text node, the document
  });
});

describe("the keys line", () => {
  it("is kept apart from the help, so help never repeats the gestures", () => {
    expect(helpAttrs("Zoom", "How far the picture is zoomed.", "Drag · Right-click: reset")).toEqual({ "data-help": "How far the picture is zoomed.", "data-help-name": "Zoom", "data-help-keys": "Drag · Right-click: reset" });
  });

  it("follows the help in a tooltip", () => {
    expect(strayHelp(el({ "data-help": "How far.", "data-help-name": "Zoom", "data-help-keys": "Drag" }))?.text).toBe("Zoom. How far. (Drag)");
  });
});
