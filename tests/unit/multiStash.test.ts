import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMultiAttempt, saveMultiAttempt } from "@/lib/scramble/multiStash";

describe("MultiBLD scrambles kept on the device", () => {
  let sStored: string | null = null;
  beforeEach(() => {
    sStored = null;
    vi.stubGlobal("localStorage", { getItem: () => sStored, setItem: (_s: string, v: string) => (sStored = v) });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives the open attempt back to its own session only", () => {
    expect(loadMultiAttempt("s1")).toBeNull();
    saveMultiAttempt({ sSessionId: "s1", nCubes: 3, aScrambles: ["R", "U"] });
    expect(loadMultiAttempt("s1")).toEqual({ sSessionId: "s1", nCubes: 3, aScrambles: ["R", "U"] });
    expect(loadMultiAttempt("s2")).toBeNull();
  });

  it("survives broken and blocked storage", () => {
    sStored = "{broken";
    expect(loadMultiAttempt("s1")).toBeNull();
    sStored = '{"sSessionId":"s1","nCubes":1,"aScrambles":[]}';
    expect(loadMultiAttempt("s1")).toBeNull();
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    expect(() => saveMultiAttempt({ sSessionId: "s1", nCubes: 2, aScrambles: [] })).not.toThrow();
  });
});
