import { describe, expect, it } from "vitest";
import { A_RELAY_TYPES, isRelayType, joinRelay, parseRelay, relayLabels, relayParts, S_DEFAULT_RELAY } from "@/lib/scramble/relay";
import { effectiveScrambleType, parseScrambleKey, scrambleKey, scrambleTypesFor } from "@/lib/scramble/scrambleTypes";
import { eventsForSessionType } from "@/lib/scramble/events";

const S_MINX = "R++ D-- R-- D++ U\nR-- D++ R++ D-- U'";

describe("relay scrambles", () => {
  it("labels the parts, numbering a puzzle that repeats", () => {
    expect(relayLabels(["222", "333", "444"])).toEqual(["2x2", "3x3", "4x4"]);
    expect(relayLabels(["333", "333", "333"])).toEqual(["3x3 #1", "3x3 #2", "3x3 #3"]);
    expect(relayLabels(relayParts("mguild"))).toEqual(["2x2", "3x3", "4x4", "5x5", "OH", "Clock", "Megaminx", "Pyraminx", "Skewb", "Square-1"]);
  });

  it("joins and parses back every part, a Megaminx part with its lines", () => {
    const aParts = relayParts("rminx");
    const s = joinRelay(aParts, ["U L' r b", "R U' L B", S_MINX]);
    expect(s).toBe(`Pyraminx: U L' r b\nSkewb: R U' L B\nMegaminx: ${S_MINX}`);
    expect(parseRelay(s)).toEqual([
      { sLabel: "Pyraminx", event: "pyram", sScramble: "U L' r b" },
      { sLabel: "Skewb", event: "skewb", sScramble: "R U' L B" },
      { sLabel: "Megaminx", event: "minx", sScramble: S_MINX },
    ]);
    const s3 = joinRelay(relayParts("r3x3_3"), ["R", "U", "F"]);
    expect(parseRelay(s3)?.map((p) => [p.sLabel, p.event, p.sScramble])).toEqual([
      ["3x3 #1", "333", "R"],
      ["3x3 #2", "333", "U"],
      ["3x3 #3", "333", "F"],
    ]);
    const sSq1 = joinRelay(["sq1", "clock"], ["(1, 0) / (-3, 3) /", "UR3- DR1- ALL5+ y2 U3- UR"]);
    expect(parseRelay(sSq1)?.map((p) => p.sScramble)).toEqual(["(1, 0) / (-3, 3) /", "UR3- DR1- ALL5+ y2 U3- UR"]);
  });

  it("does not take other scrambles for a relay", () => {
    expect(parseRelay("R U R' U'")).toBeNull();
    expect(parseRelay(S_MINX)).toBeNull();
    expect(parseRelay("(1, 0) / (-3, 3) /")).toBeNull();
    expect(parseRelay("3x3: R U")).toBeNull();
    expect(parseRelay("Foo: R\nBar: U")).toBeNull();
  });

  it("is a scramble type of the Relay event, 2-4 without a choice", () => {
    expect(scrambleTypesFor("relay").map((t) => t.id)).toEqual(A_RELAY_TYPES.map((t) => t.id));
    expect(scrambleTypesFor("relay").find((t) => t.id === "r2345")?.sNote).toBe("2x2, 3x3, 4x4, 5x5");
    expect(effectiveScrambleType("relay", undefined)?.id).toBe(S_DEFAULT_RELAY);
    expect(effectiveScrambleType("relay", "pll")?.id).toBe(S_DEFAULT_RELAY);
    expect(effectiveScrambleType("relay", "mguild")?.name).toBe("Mini Guildford");
    expect(effectiveScrambleType("333", "mguild")).toBeNull();
    expect(scrambleKey("relay", undefined)).toBe("relay:r234");
    expect(parseScrambleKey("relay:guild")).toEqual({ sEvent: "relay", sType: "guild", type: { kind: "relay", id: "guild" } });
    expect(parseScrambleKey("relay")).toEqual({ sEvent: "relay", sType: "r234", type: { kind: "relay", id: "r234" } });
    expect(isRelayType("r234567")).toBe(true);
    expect(isRelayType("pll")).toBe(false);
  });

  it("is no comp sim event", () => {
    expect(eventsForSessionType("compsim").some((e) => e.id === "relay")).toBe(false);
    expect(eventsForSessionType("standard").some((e) => e.id === "relay")).toBe(true);
  });
});
