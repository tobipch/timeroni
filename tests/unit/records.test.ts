import { describe, expect, it } from "vitest";
import { A_WCA_COUNTRIES, countryByIso2 } from "@/lib/records/countries";
import { averageSize, averageValue, buildRegionRecords, formatRecord, isBestWcaAverage, isOfficialScramble, personalValues, topTier, wcaPersonalSchema, regionRecordsSchema, recordHits, recordName, recordTier, singleValue, wcaRecordsSchema, type RegionRecords } from "@/lib/records/records";

// Sample values in the WCA's shape (not real records).
const raw = wcaRecordsSchema.parse({
  world_records: { "333": { single: 305, average: 395 }, "333fm": { single: 16, average: 2100 }, "333mbf": { single: 380357600 }, "666": { single: 5800, average: 6100 }, "BAD!": { single: 1 } },
  continental_records: { _Europe: { "333": { single: 406, average: 458 } } },
  national_records: { Switzerland: { "333": { single: 548, average: 630 }, "333fm": { single: 22, average: 2733 } } },
});
const records = buildRegionRecords(raw, "CH") as RegionRecords;
const solve = (timeMs: number, patch: Partial<{ penalty: "none" | "plus2" | "dnf"; event: string; multi: { solved: number; attempted: number }; scrambleType: string }> = {}) => ({
  timeMs,
  penalty: patch.penalty ?? "none",
  event: patch.event ?? "333",
  ...(patch.multi ? { multi: patch.multi } : {}),
  ...(patch.scrambleType ? { scrambleType: patch.scrambleType } : {}),
});

describe("record crowns", () => {
  it("knows the WCA countries and their continents", () => {
    expect(A_WCA_COUNTRIES.length).toBeGreaterThan(190);
    expect(countryByIso2("US")).toMatchObject({ sId: "USA", sContinent: "_North America" });
    expect(countryByIso2("ZZ")).toBeNull();
  });

  it("builds one country's records; unknown countries and events without records stay out", () => {
    expect(records).toMatchObject({ sCountryName: "Switzerland", sContinentName: "Europe", sContinentRecordName: "ER" });
    expect(records.events["333"]).toEqual({ nr: { single: 548, average: 630 }, cr: { single: 406, average: 458 }, wr: { single: 305, average: 395 } });
    expect(records.events["666"]).toEqual({ nr: {}, cr: {}, wr: { single: 5800, average: 6100 } });
    expect(records.events["BAD!"]).toBeUndefined();
    expect(buildRegionRecords(raw, "ZZ")).toBeNull();
  });

  it("singles in WCA units: truncated centiseconds, +2 included, FMC moves, MultiBLD encoded", () => {
    expect(singleValue(solve(5219))).toBe(521);
    expect(singleValue(solve(3219, { penalty: "plus2" }))).toBe(521);
    expect(singleValue(solve(5000, { penalty: "dnf" }))).toBeNull();
    expect(singleValue(solve(0))).toBeNull();
    expect(singleValue(solve(612_345))).toBe(61_200);
    expect(singleValue(solve(28_000, { event: "333fm" }))).toBe(28);
    expect(singleValue(solve(3_130_000, { event: "333mbf", multi: { solved: 7, attempted: 8 } }))).toBe(930_313_001);
    expect(singleValue(solve(100_000, { event: "333mbf", multi: { solved: 1, attempted: 2 } }))).toBeNull();
  });

  it("averages: Ao5 or Mo3 of the newest results, rounded to centiseconds; DNF or too few gives none", () => {
    expect(averageSize("333")).toEqual({ nSize: 5, bMean: false });
    expect(averageSize("444bf")).toEqual({ nSize: 3, bMean: true });
    // 3BLD: the WCA records an Ao5 now, no longer a Mo3.
    expect(averageSize("333bf")).toEqual({ nSize: 5, bMean: false });
    expect(averageSize("333mbf")).toBeNull();
    expect(averageValue([solve(6000), solve(6010), solve(6025), solve(1000), solve(9000), solve(1)], "333")).toEqual({ nMs: 6011.666666666667, nValue: 601 });
    expect(averageValue([solve(6000), solve(6010)], "333")).toBeNull();
    expect(averageValue([solve(6000, { penalty: "dnf" }), solve(1, { penalty: "dnf" }), solve(3), solve(4), solve(5)], "333")).toBeNull();
    expect(averageValue([28_000, 27_000, 27_000].map((n) => solve(n, { event: "333fm" })), "333fm")?.nValue).toBe(2733);
    expect(averageValue([solve(5)], "333mbf")).toBeNull();
  });

  it("only official scrambles count: no record for a practice scramble type", () => {
    expect(isOfficialScramble({})).toBe(true);
    expect(isOfficialScramble({ scrambleType: "o222" })).toBe(true);
    expect(isOfficialScramble({ scrambleType: "edges" })).toBe(false);
    expect(singleValue(solve(5219, { event: "333bf", scrambleType: "edges" }))).toBeNull();
    expect(singleValue(solve(1500, { event: "222", scrambleType: "o222" }))).toBe(150);
    expect(singleValue(solve(1500, { event: "222", scrambleType: "cll" }))).toBeNull();
    const aOfficial = [solve(6000), solve(6010), solve(6025), solve(1000), solve(9000)];
    expect(averageValue(aOfficial, "333")?.nValue).toBe(601);
    // One practice solve inside the window: no average; outside the window it does not matter.
    expect(averageValue([solve(6000), solve(6010, { scrambleType: "pll" }), solve(6025), solve(1000), solve(9000)], "333")).toBeNull();
    expect(averageValue([...aOfficial, solve(1, { scrambleType: "pll" })], "333")?.nValue).toBe(601);
  });

  it("the highest tier at or under a record wins; a tie counts", () => {
    expect(recordTier(548, "single", records, "333")).toBe("nr");
    expect(recordTier(549, "single", records, "333")).toBeNull();
    expect(recordTier(406, "single", records, "333")).toBe("cr");
    expect(recordTier(300, "single", records, "333")).toBe("wr");
    expect(recordTier(5900, "average", records, "666")).toBe("wr");
    expect(recordTier(null, "single", records, "333")).toBeNull();
    expect(recordTier(1, "single", records, "sq1")).toBeNull();
    expect(recordTier(1, "single", null, "333")).toBeNull();
  });

  it("names and formats the records", () => {
    expect(recordName("nr", records)).toBe("Switzerland NR");
    expect(recordName("cr", records)).toBe("Europe ER");
    expect(recordName("wr", records)).toBe("WR");
    expect(formatRecord(548, "single", "333")).toBe("5.48");
    expect(formatRecord(7305, "single", "666")).toBe("1:13.05");
    expect(formatRecord(16, "single", "333fm")).toBe("16");
    expect(formatRecord(2100, "average", "333fm")).toBe("21.00");
    expect(formatRecord(380357600, "single", "333mbf")).toBe("61/61 59:36");
  });

  it("lists the hits of a single and its average", () => {
    expect(recordHits(521, 601, records, "333")).toEqual([
      { kind: "single", tier: "nr", nValue: 521, nRecord: 548 },
      { kind: "average", tier: "nr", nValue: 601, nRecord: 630 },
    ]);
    expect(recordHits(600, null, records, "333")).toEqual([]);
  });
});

describe("PR crowns: times under the own WCA PR", () => {
  const personal = personalValues(
    wcaPersonalSchema.parse({ personal_records: { "333": { single: { best: 980, world_rank: 1 }, average: { best: 1150 } }, "444": { single: { best: 4200 } }, "222": { single: null, average: { best: -1 } }, "BAD!": { single: { best: 1 } } } }),
  );
  const own: RegionRecords = { ...records, personal };

  it("reads the PRs of a WCA profile", () => {
    expect(personal).toEqual({ "333": { single: 980, average: 1150 }, "444": { single: 4200 } });
    expect(personalValues(wcaPersonalSchema.parse({}))).toEqual({});
    expect(regionRecordsSchema.parse(JSON.parse(JSON.stringify(own))).personal).toEqual(personal);
  });

  it("only really faster times count, and a higher record wins", () => {
    expect(recordTier(979, "single", own, "333")).toBe("pr");
    expect(recordTier(980, "single", own, "333")).toBeNull();
    expect(recordTier(1149, "average", own, "333")).toBe("pr");
    expect(recordTier(540, "single", own, "333")).toBe("nr");
    expect(recordTier(979, "single", records, "333")).toBeNull();
    expect(recordTier(1, "average", own, "444")).toBeNull();
  });

  it("names the PR and finds the highest tier of a solve", () => {
    const aHits = recordHits(540, 1100, own, "333");
    expect(aHits).toEqual([
      { kind: "single", tier: "nr", nValue: 540, nRecord: 548 },
      { kind: "average", tier: "pr", nValue: 1100, nRecord: 1150 },
    ]);
    expect(topTier(aHits)).toBe("nr");
    expect(topTier(aHits.slice(1))).toBe("pr");
    expect(recordName("pr", own)).toBe("WCA PR");
  });

  it("knows whether a WCA average is the best of the session", () => {
    const of = (...aTimes: number[]) => aTimes.map((timeMs) => ({ timeMs, penalty: "none" as const }));
    // Newest first: the newest Ao5 is 10.00, the one before it 11.00.
    const aSolves = of(9000, 10_000, 10_000, 10_000, 12_000, 13_000);
    expect(isBestWcaAverage(aSolves, "333", 10_000)).toBe(true);
    expect(isBestWcaAverage(of(20_000, 20_000, 10_000, 10_000, 10_000, 10_000, 10_000), "333", 13_333)).toBe(false);
    expect(isBestWcaAverage(of(70_000, 60_000, 60_000, 60_000), "666", 63_334)).toBe(false);
    expect(isBestWcaAverage(aSolves, "333mbf", 1)).toBe(false);
    expect(isBestWcaAverage(of(1), "333", 1)).toBe(false);
  });
});
