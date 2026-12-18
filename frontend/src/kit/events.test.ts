import { describe, expect, it } from "vitest";
import { eventMarks, markHelp, rateSteps, EVENT_KINDS } from "./events";
import type { TrainEvent } from "../protocol";

const ev = (step: number, kind: TrainEvent["kind"], text: string): TrainEvent => ({ step, kind, key: text, label: text, text });

describe("eventMarks", () => {
  it("places each event on the chart's step axis", () => {
    const marks = eventMarks([ev(0, "train", "a"), ev(50, "goal", "b"), ev(100, "network", "c")], 0, 100, 40, 240);
    expect(marks.map((m) => m.x)).toEqual([40, 140, 240]);
    expect(marks.map((m) => m.kinds)).toEqual([["train"], ["goal"], ["network"]]);
  });

  it("puts events a few pixels apart into one mark, kinds in a fixed order", () => {
    const marks = eventMarks([ev(10, "goal", "a"), ev(11, "train", "b"), ev(12, "goal", "c")], 0, 1000, 0, 200);
    expect(marks).toHaveLength(1);
    expect(marks[0].kinds).toEqual(["train", "goal"]);
    expect(marks[0].events).toHaveLength(3);
  });

  it("keeps events outside the steps drawn at the chart's ends", () => {
    const marks = eventMarks([ev(5, "train", "a"), ev(500, "train", "b")], 100, 200, 0, 100);
    expect(marks.map((m) => m.x)).toEqual([0, 100]);
  });
});

describe("markHelp", () => {
  it("names the step, or the steps, and lists the changes", () => {
    expect(markHelp({ x: 0, kinds: ["train"], events: [ev(120, "train", "Learning rate 0.001 → 0.0005")] })).toEqual({
      title: "Step 120",
      text: "Learning rate 0.001 → 0.0005.",
    });
    const two = markHelp({ x: 0, kinds: ["train", "goal"], events: [ev(120, "train", "A"), ev(130, "goal", "B")] });
    expect(two).toEqual({ title: "Steps 120–130", text: "A. B." });
  });

  it("has a name and a colour for every kind", () => {
    for (const k of Object.values(EVENT_KINDS)) expect(k.name && k.colour.startsWith("var(--c-event-")).toBeTruthy();
  });
});

describe("rateSteps", () => {
  it("lists the steps where the layer's learning rates changed, once each, in order", () => {
    const rate = (step: number): TrainEvent => ({ step, kind: "train", key: "train.rates", label: "Layer rates changed", text: "Layer rates changed" });
    expect(rateSteps([rate(40), ev(10, "train", "train.lr"), rate(12), rate(40)])).toEqual([12, 40]);
    expect(rateSteps([])).toEqual([]);
  });
});
