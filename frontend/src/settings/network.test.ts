import { describe, expect, it } from "vitest";
import { DEFAULT_NET } from "../protocol";
import { NETWORK } from "./network";

describe("network settings", () => {
  it("offers a multiplicative filter network beside tanh and sine", () => {
    expect(NETWORK.activation.options.map((o) => o.value)).toEqual(["tanh", "sine", "mfn"]);
  });

  it("starts a sine network's first omega at 15, like SIREN's 30 over half the span", () => {
    expect(DEFAULT_NET.first_omega0).toBe(15);
  });
});
