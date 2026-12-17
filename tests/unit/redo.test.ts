import { describe, expect, it } from "vitest";
import { requestRedo, subscribeRedo, takeRedo } from "@/lib/scramble/redo";

describe("redo scramble handoff", () => {
  it("hands the scramble to its session once", () => {
    requestRedo("a", "R U");
    expect(takeRedo("b")).toBeNull();
    expect(takeRedo("a")).toBe("R U");
    expect(takeRedo("a")).toBeNull();
  });

  it("tells an open timer", () => {
    const aSeen: (string | null)[] = [];
    const unsubscribe = subscribeRedo(() => aSeen.push(takeRedo("a")));
    requestRedo("a", "F2");
    unsubscribe();
    requestRedo("a", "B");
    expect(aSeen).toEqual(["F2"]);
    expect(takeRedo("a")).toBe("B");
  });
});
