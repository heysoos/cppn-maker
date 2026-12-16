import { describe, expect, it } from "vitest";
import { addMenu, afterRemove, selectedGoal } from "./goals";
import { ADD_ITEMS, CATEGORIES } from "../settings/objectives";

describe("goal tiles", () => {
  it("shows the chosen goal's settings, or the first goal's when none is chosen or it is gone", () => {
    expect(selectedGoal(["a", "b", "c"], "b")).toBe("b");
    expect(selectedGoal(["a", "b", "c"], null)).toBe("a");
    expect(selectedGoal(["a", "b", "c"], "gone")).toBe("a");
    expect(selectedGoal([], "a")).toBeNull();
  });

  it("after a goal is removed, chooses the one that took its place, else the one before", () => {
    expect(afterRemove(["a", "b", "c"], "b")).toBe("c");
    expect(afterRemove(["a", "b", "c"], "c")).toBe("b");
    expect(afterRemove(["a"], "a")).toBeNull();
  });

  it("groups the + Goal menu by category in legend order, new targets before anchors", () => {
    const groups = addMenu(ADD_ITEMS);
    const order = Object.keys(CATEGORIES);
    expect(groups.map((g) => order.indexOf(g.category))).toEqual([...groups.map((g) => order.indexOf(g.category))].sort((x, y) => x - y));
    expect(groups.flatMap((g) => g.items)).toHaveLength(ADD_ITEMS.length);
    for (const g of groups) {
      const anchors = g.items.map((i) => i.anchor);
      expect(anchors).toEqual([...anchors].sort((x, y) => Number(x) - Number(y)));
      expect(g.items.every((i) => i.category === g.category)).toBe(true);
    }
  });
});
