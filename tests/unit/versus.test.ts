import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultName, playerStats, roundWinners, score, seatName, sessionWinners, versusSessionSchema, type VersusRound, type VersusSession } from "@/lib/versus/model";
import { createVersusSession, deleteVersusSession, getVersusState, openVersusSession, resetVersusStoreForTests, setRoundResult, startRound } from "@/lib/versus/store";

const round = (...a: ([number, string] | null)[]): VersusRound => ({
  id: crypto.randomUUID(),
  scramble: "R U",
  results: a.map((r) => (r ? { timeMs: r[0], penalty: r[1] as "none" } : null)),
  createdAt: 0,
});

describe("versus rules", () => {
  it("the faster effective time wins; +2 counts; DNF loses; equal or two DNFs tie", () => {
    expect(roundWinners(round([9000, "none"], [10000, "none"]))).toEqual([0]);
    expect(roundWinners(round([9000, "plus2"], [10000, "none"]))).toEqual([1]);
    expect(roundWinners(round([9000, "dnf"], [30000, "none"]))).toEqual([1]);
    expect(roundWinners(round([9000, "none"], [9000, "none"]))).toEqual([0, 1]);
    expect(roundWinners(round([9000, "dnf"], [8000, "dnf"]))).toEqual([0, 1]);
    expect(roundWinners(round([9000, "none"], null))).toBeNull();
  });

  it("a tie gives both a point; open rounds count nothing", () => {
    expect(score({ players: ["A", "B"], rounds: [round([9000, "none"], [10000, "none"]), round([9000, "none"], [9000, "none"]), round([1, "none"], null)] })).toEqual([2, 1]);
  });

  it("a session with a target has a winner once someone reaches it", () => {
    const session = { players: ["A", "B"], nTarget: 2, rounds: [round([1, "none"], [2, "none"])] } as VersusSession;
    expect(sessionWinners(session)).toBeNull();
    expect(sessionWinners({ ...session, rounds: [...session.rounds, round([1, "none"], [2, "none"])] })).toEqual([0]);
    expect(sessionWinners({ ...session, rounds: [round([1, "none"], [1, "none"]), round([1, "none"], [1, "none"])] })).toEqual([0, 1]);
    expect(sessionWinners({ ...session, nTarget: null })).toBeNull();
  });

  it("player stats: AO5 / AO12 over that player's results, mean without DNFs", () => {
    const aRounds = [10, 11, 12, 13, 14].map((n) => round([n * 1000, "none"], [n * 2000, "none"]));
    expect(playerStats(aRounds, 0)).toEqual({ nAo5: 12000, nAo12: null, nMean: 12000 });
    expect(playerStats(aRounds, 1).nAo5).toBe(24000);
  });
});

describe("three and four players", () => {
  const players = ["Ann", "Bob", "Cem", "Dana"];

  it("only the fastest get the point; a shared best time and four DNFs give it to all of them", () => {
    expect(roundWinners(round([9000, "none"], [8000, "none"], [8500, "none"]))).toEqual([1]);
    expect(roundWinners(round([9000, "none"], [8000, "none"], [8000, "none"], [6000, "plus2"]))).toEqual([1, 2, 3]);
    expect(roundWinners(round([1, "dnf"], [2, "dnf"], [3, "dnf"], [4, "dnf"]))).toEqual([0, 1, 2, 3]);
    expect(roundWinners(round([9000, "none"], [8000, "none"], null))).toBeNull();
    const rounds = [round([1, "none"], [2, "none"], [3, "none"], [4, "none"]), round([5, "none"], [2, "none"], [3, "none"], [2, "none"])];
    expect(score({ players, rounds })).toEqual([1, 1, 0, 1]);
    expect(sessionWinners({ players, rounds, nTarget: 2 })).toBeNull();
    expect(sessionWinners({ players, rounds, nTarget: 1 })).toEqual([0, 1, 3]);
    expect(playerStats(rounds, 2).nMean).toBe(3);
  });

  it("names: seats of the form, a session name of at most 50 characters", () => {
    expect([0, 1, 2].map((n) => seatName(3, n))).toEqual(["top", "bottom left", "bottom right"]);
    expect(seatName(2, 1)).toBe("bottom");
    expect(defaultName(players)).toBe("Ann vs Bob vs Cem vs Dana");
    const sLong = defaultName(players.map(() => "x".repeat(20)));
    expect(sLong).toHaveLength(50);
    expect(sLong.endsWith("...")).toBe(true);
  });

  it("a stored session needs two to four players and one result per player in each round", () => {
    const base = { id: "s", name: "", event: "333", nTarget: null, createdAt: 0, updatedAt: 0 };
    const isValid = (nPlayers: number, nResults: number) => versusSessionSchema.safeParse({ ...base, players: Array(nPlayers).fill("x"), rounds: [round(...Array(nResults).fill(null))] }).success;
    expect([isValid(2, 2), isValid(3, 3), isValid(4, 4)]).toEqual([true, true, true]);
    expect([isValid(1, 1), isValid(5, 5), isValid(3, 2), isValid(2, 3)]).toEqual([false, false, false, false]);
  });
});

describe("versus store", () => {
  beforeEach(() => {
    // Node has no window: a Map-backed localStorage stands in.
    const mStore = new Map<string, string>();
    vi.stubGlobal("window", Object.assign(new EventTarget(), {
      localStorage: {
        getItem: (k: string) => mStore.get(k) ?? null,
        setItem: (k: string, v: string) => void mStore.set(k, v),
        clear: () => mStore.clear(),
      },
    }));
    resetVersusStoreForTests();
  });

  it("creates a session, opens one round at a time and keeps results across a reload", () => {
    const session = createVersusSession({ name: "Duel", players: ["A", "B"], event: "333", nTarget: null });
    startRound(session.id, "R U R'");
    startRound(session.id, "F2");
    const sRound = getVersusState().aSessions[0]?.rounds[0]?.id ?? "";
    expect(getVersusState().aSessions[0]?.rounds).toHaveLength(1);
    setRoundResult(session.id, sRound, 1, { timeMs: 9000, penalty: "none" });
    setRoundResult(session.id, sRound, 0, { timeMs: 8000, penalty: "plus2" });
    startRound(session.id, "F2");
    resetVersusStoreForTests();
    const reloaded = getVersusState();
    expect(reloaded.sActiveId).toBe(session.id);
    expect(reloaded.aSessions[0]?.rounds.map((r) => r.scramble)).toEqual(["R U R'", "F2"]);
    expect(score(reloaded.aSessions[0] ?? session)).toEqual([0, 1]);
  });

  it("four players: the round stays open until the last result is in", () => {
    const session = createVersusSession({ name: "Four", players: ["A", "B", "C", "D"], event: "333", nTarget: null });
    startRound(session.id, "R");
    const sRound = getVersusState().aSessions[0]?.rounds[0]?.id ?? "";
    for (const n of [3, 0, 2]) setRoundResult(session.id, sRound, n, { timeMs: 9000 + n, penalty: "none" });
    startRound(session.id, "U");
    expect(getVersusState().aSessions[0]?.rounds).toHaveLength(1);
    setRoundResult(session.id, sRound, 1, { timeMs: 8000, penalty: "none" });
    startRound(session.id, "U");
    resetVersusStoreForTests();
    const reloaded = getVersusState().aSessions[0];
    expect(reloaded?.rounds.map((x) => x.results.length)).toEqual([4, 4]);
    expect(score(reloaded ?? session)).toEqual([0, 1, 0, 0]);
  });

  it("skips invalid stored sessions and keeps the valid ones", () => {
    const session = createVersusSession({ name: "Ok", players: ["A", "B"], event: "222", nTarget: 5 });
    const stored = JSON.parse(window.localStorage.getItem("timeroni.versus.v1") ?? "{}") as { aSessions: unknown[] };
    stored.aSessions.push({ id: "", name: 3 });
    window.localStorage.setItem("timeroni.versus.v1", JSON.stringify(stored));
    resetVersusStoreForTests();
    expect(getVersusState().aSessions.map((s) => s.id)).toEqual([session.id]);
  });

  it("opens and deletes sessions", () => {
    const a = createVersusSession({ name: "A", players: ["x", "y"], event: "333", nTarget: null });
    const b = createVersusSession({ name: "B", players: ["x", "y"], event: "333", nTarget: null });
    openVersusSession(a.id);
    expect(getVersusState().sActiveId).toBe(a.id);
    deleteVersusSession(a.id);
    expect(getVersusState().sActiveId).toBeNull();
    deleteVersusSession(b.id);
    expect(getVersusState().aSessions).toEqual([]);
  });

  it("takes over what another tab saved, and keeps its own open session", () => {
    const own = createVersusSession({ name: "Own", players: ["x", "y"], event: "333", nTarget: null });
    const stored = JSON.parse(window.localStorage.getItem("timeroni.versus.v1") ?? "{}") as { aSessions: VersusSession[]; sActiveId: string | null };
    const other = { ...own, id: "other", name: "Other tab" };
    window.localStorage.setItem("timeroni.versus.v1", JSON.stringify({ aSessions: [other, ...stored.aSessions], sActiveId: "other" }));
    window.dispatchEvent(Object.assign(new Event("storage"), { key: "timeroni.versus.v1" }));
    expect(getVersusState().sActiveId).toBe(own.id);
    startRound(own.id, "R U");
    const after = JSON.parse(window.localStorage.getItem("timeroni.versus.v1") ?? "{}") as { aSessions: VersusSession[] };
    expect(after.aSessions.map((s) => [s.name, s.rounds.length])).toEqual([["Other tab", 0], ["Own", 1]]);
    // Something else changed: nothing happens.
    window.dispatchEvent(Object.assign(new Event("storage"), { key: "other" }));
    expect(getVersusState().aSessions).toHaveLength(2);
  });

  it("a failed save is reported and the change stays in memory", () => {
    vi.stubGlobal("window", Object.assign(new EventTarget(), {
      localStorage: {
        getItem: () => "not json",
        setItem: () => {
          throw new Error("quota");
        },
      },
    }));
    resetVersusStoreForTests();
    const vError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    createVersusSession({ name: "A", players: ["x", "y"], event: "333", nTarget: null });
    expect(getVersusState().bSaveFailed).toBe(true);
    expect(getVersusState().aSessions).toHaveLength(1);
    expect(vError).toHaveBeenCalled();
    vError.mockRestore();
  });
});
