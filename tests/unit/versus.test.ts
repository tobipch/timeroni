import { beforeEach, describe, expect, it, vi } from "vitest";
import { playerStats, roundOutcome, score, sessionWinner, type VersusRound, type VersusSession } from "@/lib/versus/model";
import { createVersusSession, deleteVersusSession, getVersusState, openVersusSession, resetVersusStoreForTests, setRoundResult, startRound } from "@/lib/versus/store";

const round = (a: [number, string] | null, b: [number, string] | null): VersusRound => ({
  id: crypto.randomUUID(),
  scramble: "R U",
  results: [a ? { timeMs: a[0], penalty: a[1] as "none" } : null, b ? { timeMs: b[0], penalty: b[1] as "none" } : null],
  createdAt: 0,
});

describe("versus rules", () => {
  it("the faster effective time wins; +2 counts; DNF loses; equal or two DNFs tie", () => {
    expect(roundOutcome(round([9000, "none"], [10000, "none"]))).toBe(0);
    expect(roundOutcome(round([9000, "plus2"], [10000, "none"]))).toBe(1);
    expect(roundOutcome(round([9000, "dnf"], [30000, "none"]))).toBe(1);
    expect(roundOutcome(round([9000, "none"], [9000, "none"]))).toBe("tie");
    expect(roundOutcome(round([9000, "dnf"], [8000, "dnf"]))).toBe("tie");
    expect(roundOutcome(round([9000, "none"], null))).toBeNull();
  });

  it("a tie gives both a point; open rounds count nothing", () => {
    expect(score([round([9000, "none"], [10000, "none"]), round([9000, "none"], [9000, "none"]), round([1, "none"], null)])).toEqual([2, 1]);
  });

  it("a session with a target has a winner once someone reaches it", () => {
    const session = { nTarget: 2, rounds: [round([1, "none"], [2, "none"])] } as VersusSession;
    expect(sessionWinner(session)).toBeNull();
    expect(sessionWinner({ ...session, rounds: [...session.rounds, round([1, "none"], [2, "none"])] })).toBe(0);
    expect(sessionWinner({ ...session, rounds: [round([1, "none"], [1, "none"]), round([1, "none"], [1, "none"])] })).toBe("tie");
    expect(sessionWinner({ ...session, nTarget: null })).toBeNull();
  });

  it("player stats: AO5 / AO12 over that player's results, mean without DNFs", () => {
    const aRounds = [10, 11, 12, 13, 14].map((n) => round([n * 1000, "none"], [n * 2000, "none"]));
    expect(playerStats(aRounds, 0)).toEqual({ nAo5: 12000, nAo12: null, nMean: 12000 });
    expect(playerStats(aRounds, 1).nAo5).toBe(24000);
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
    expect(score(reloaded.aSessions[0]?.rounds ?? [])).toEqual([0, 1]);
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
