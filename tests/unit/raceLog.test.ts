import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newPlayer, newRound, type Game, type Result } from "@/lib/play/game";
import { loadRaces, raceNumbers, raceResult, saveRace, withRace, type PastRace } from "@/lib/play/raceLog";

const res = (ms: number, pen: Result["pen"] = "none"): Result => ({ id: "solve-id", ms, pen });
const player = (s: string) => newPlayer({ type: "race", n: 3 }, s, s.toUpperCase(), null);
const game = (patch: Partial<Game> = {}): Game => ({
  nId: 1, type: "race", by: "a", event: "333", n: 1, fair: "real", st: "end", aAsked: [], aNo: [], players: [player("a"), player("b")], nRound: 1,
  cur: { ...newRound("R U"), res: { a: res(9000), b: res(8500) }, bDone: true }, aRounds: [], sNext: null, nUntil: null, bLast: false, bStopped: false, ...patch,
});
const race = (patch: Partial<PastRace> = {}): PastRace => ({ ...(raceResult(game(), "KXRT", "a", 1000) as PastRace), ...patch });

describe("results of a race", () => {
  const mStore = new Map<string, string>();
  beforeEach(() => {
    mStore.clear();
    vi.stubGlobal("localStorage", { getItem: (s: string) => mStore.get(s) ?? null, setItem: (s: string, v: string) => void mStore.set(s, v) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("every round, the winner first; nothing before the first round or for a royale", () => {
    expect(race()).toMatchObject({ winner: "b", bOver: true, players: [{ pid: "b", nPoints: 1 }, { pid: "a", nPoints: 0 }], aRounds: [{ nRound: 1, aHit: ["b"] }] });
    expect(raceResult(game({ cur: newRound() }), "KXRT", "a", 0)).toBeNull();
    expect(raceResult(game({ type: "royale" }), "KXRT", "a", 0)).toBeNull();
  });

  it("best and mean with +2, without DNFs", () => {
    const aRounds = [res(9000), res(8000, "plus2"), res(1, "dnf")].map((r, i) => ({ nRound: i + 1, res: { a: r }, aHit: [] }));
    expect(raceNumbers(aRounds, "a")).toEqual({ nBest: 9000, nMean: 9500 });
    expect(raceNumbers(aRounds, "b")).toBeNull();
  });

  it("is kept once, updated in place, the newest first", () => {
    saveRace(race({ bOver: false }));
    saveRace(race({ nId: 2, at: 5000 }));
    saveRace(race({ at: 9000 }));
    expect(loadRaces().map((r) => [r.nId, r.at, r.bOver])).toEqual([[1, 1000, true], [2, 5000, true]]);
    // The same code days later is another race.
    expect(withRace(loadRaces(), race({ at: 1e9 }))).toHaveLength(3);
  });

  it("does not fill the storage, and skips what it cannot read", () => {
    const aLong = Array.from({ length: 100 }, (_, i) => ({ nRound: i, res: Object.fromEntries(Array.from({ length: 16 }, (__, k) => [`person-${k}`, { ms: 9000, pen: "none" as const }])), aHit: [] }));
    let aRaces: PastRace[] = [];
    for (let i = 0; i < 20; i++) aRaces = withRace(aRaces, race({ nId: i, aRounds: aLong }));
    expect(JSON.stringify(aRaces).length).toBeLessThan(310_000);
    expect(aRaces[0]?.nId).toBe(19);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mStore.set("timeroni.races.v1", JSON.stringify([race(), { code: 1 }]));
    expect(loadRaces()).toHaveLength(1);
    for (const s of ["{", "{}"]) {
      mStore.set("timeroni.races.v1", s);
      expect(loadRaces()).toEqual([]);
    }
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("full"); } });
    expect(() => saveRace(race())).not.toThrow();
  });
});
