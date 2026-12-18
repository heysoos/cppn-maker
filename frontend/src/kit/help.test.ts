import { describe, expect, it } from "vitest";
import { adoptTitle, helpAttrs, pointedHelp, showStrayHelp, useHelp } from "./help";

/** A stand-in for an element: its attributes, and which selectors an ancestor (or itself) matches. */
function el(attrs: Record<string, string>, inside: string[] = []) {
  const self: any = {
    getAttribute: (name: string) => attrs[name] ?? null,
    closest: (selector: string) => (selector === "[data-help]" ? ("data-help" in attrs ? self : null) : inside.includes(selector) ? {} : null),
  };
  return self;
}

/** A stand-in for an element with a title, for adoptTitle. */
function titled(attrs: Record<string, string>) {
  const a = { ...attrs };
  return {
    attrs: a,
    getAttribute: (name: string) => a[name] ?? null,
    hasAttribute: (name: string) => name in a,
    setAttribute: (name: string, value: string) => void (a[name] = value),
    removeAttribute: (name: string) => void delete a[name],
  };
}

describe("help outside the side panel", () => {
  it("goes to the help bar too, never to a tooltip: the Layers panel, the top bar, the tools, dialogs", () => {
    useHelp.getState().show(null);
    showStrayHelp(el({ "data-help": "Add a CPPN layer", "data-help-name": "Add" }));
    expect(useHelp.getState().help).toEqual({ name: "Add", text: "Add a CPPN layer", keys: null });
    showStrayHelp(el({}));
    expect(useHelp.getState().help).toBeNull();
  });

  it("is left to the panel's own scope inside one", () => {
    useHelp.getState().show({ name: null, text: "from the panel", keys: null });
    showStrayHelp(el({ "data-help": "Add a CPPN layer" }, [".hover-scope"]));
    expect(useHelp.getState().help?.text).toBe("from the panel");
    useHelp.getState().show(null);
  });

  it("a plain title becomes help, so the browser shows no tooltip, and the control keeps its name", () => {
    const button = titled({ title: "Delete layer" });
    adoptTitle(button);
    expect(button.attrs).toEqual({ "data-help": "Delete layer", "aria-label": "Delete layer", "data-help-title": "" });
  });

  it("a title that changes later (Hide, then Show) replaces the help it gave before", () => {
    const button = titled({ title: "Hide" });
    adoptTitle(button);
    button.setAttribute("title", "Show");
    adoptTitle(button);
    expect(button.attrs).toEqual({ "data-help": "Show", "aria-label": "Show", "data-help-title": "" });
  });

  it("help already there wins over a title, and an aria-label stays", () => {
    const button = titled({ title: "Delete", "data-help": "Removes the layer.", "aria-label": "Remove" });
    adoptTitle(button);
    expect(button.attrs).toEqual({ "data-help": "Removes the layer.", "aria-label": "Remove" });
    expect(() => adoptTitle(null)).not.toThrow();
  });
});

describe("the keys line", () => {
  it("is kept apart from the help, so help never repeats the gestures", () => {
    expect(helpAttrs("Zoom", "How far the picture is zoomed.", "Drag · Right-click: reset")).toEqual({ "data-help": "How far the picture is zoomed.", "data-help-name": "Zoom", "data-help-keys": "Drag · Right-click: reset" });
  });
});

describe("the help bar under the canvas", () => {
  it("reads the help of what is pointed at, with its name and keys", () => {
    expect(pointedHelp(el({ "data-help": "How far.", "data-help-name": "Zoom", "data-help-keys": "Drag" }))).toEqual({ name: "Zoom", text: "How far.", keys: "Drag" });
    expect(pointedHelp(el({ "data-help": "Add a CPPN layer" }))).toEqual({ name: null, text: "Add a CPPN layer", keys: null });
  });

  it("reads a control that has only keys", () => {
    expect(pointedHelp(el({ "data-help": "", "data-help-keys": "Right-click resets" }))).toEqual({ name: null, text: "", keys: "Right-click resets" });
  });

  it("reads nothing where there is no help", () => {
    expect(pointedHelp(el({}))).toBeNull();
    expect(pointedHelp(null)).toBeNull();
  });

  it("is told by the panel what is pointed at, and goes back to the default when the mouse leaves", () => {
    expect(useHelp.getState().help).toBeNull();
    useHelp.getState().show({ name: "Zoom", text: "How far.", keys: "Drag" });
    expect(useHelp.getState().help).toEqual({ name: "Zoom", text: "How far.", keys: "Drag" });
    useHelp.getState().show(null);
    expect(useHelp.getState().help).toBeNull();
  });
});
