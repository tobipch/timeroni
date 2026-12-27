import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readPastRecords, rememberPastRecords, replacedRecords } from "@/lib/records/past";
import type { RegionRecords } from "@/lib/records/records";

const m = new Map<string, string>();
beforeEach(() => {
  m.clear();
  vi.stubGlobal("localStorage", { getItem: (s: string) => m.get(s) ?? null, setItem: (s: string, v: string) => void m.set(s, v) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const region = (nNr: number, nPr: number | null): RegionRecords =>
  ({ sCountryIso2: "CH", sCountryName: "Switzerland", sContinentName: "Europe", sContinentRecordName: "ER", events: { "333": { nr: { single: nNr, average: 700 }, cr: { single: 400 }, wr: { single: 300 } } }, personal: nPr === null ? undefined : { "333": { single: nPr } } });

it("keeps only values that were beaten", () => {
  expect(replacedRecords(region(600, 900), region(600, 900), "q", 5)).toEqual([]);
  // A slower record (a result was taken away) or missing data is no beaten record.
  expect(replacedRecords(region(600, 900), region(650, null), "q", 5)).toEqual([]);
  expect(replacedRecords(region(600, 900), region(580, 850), "q", 5)).toEqual([
    { sOwner: "CH", sEvent: "333", level: "nr", kind: "single", nValue: 600, nUntil: 5 },
    { sOwner: "q", sEvent: "333", level: "pr", kind: "single", nValue: 900, nUntil: 5 },
  ]);
});

it("stores them on the device, capped, and survives broken or blocked storage", () => {
  const a = replacedRecords(region(600, 900), region(580, 850), "q", 5);
  rememberPastRecords([]);
  expect(m.size).toBe(0);
  rememberPastRecords(a);
  expect(readPastRecords()).toEqual(a);
  for (let i = 0; i < 300; i++) rememberPastRecords(a);
  expect(readPastRecords()).toHaveLength(500);
  m.set([...m.keys()][0]!, '[{"x":1}]');
  expect(readPastRecords()).toEqual([]);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const fail = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
  rememberPastRecords(a);
  expect(warn).toHaveBeenCalled();
});
