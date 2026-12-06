import { afterEach, describe, expect, it, vi } from "vitest";
import { N_DAY_MS } from "@/lib/export/backupReminder";
import { isNudgeRecent, isSyncNudgeDue, markNudgeDismissed, markNudgeShown, readNudgeState, type NudgeInput } from "@/lib/sync/syncNudge";

const N_NOW = Date.UTC(2026, 11, 6, 20, 0);
const due: NudgeInput = {
  state: { nShownAt: 0, nDismissed: 0 },
  nNow: N_NOW,
  bSignInOffered: true,
  bOnline: true,
  bZen: false,
  bBest: true,
  nSessionSolvesBefore: 25,
  nFirstUseAt: N_NOW - 7 * N_DAY_MS,
  nBackupReminderAt: 0,
};

describe("sync nudge", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is due for a regular user without an account after a real new best", () => {
    expect(isSyncNudgeDue(due)).toBe(true);
    expect(isSyncNudgeDue({ ...due, bSignInOffered: false })).toBe(false);
    expect(isSyncNudgeDue({ ...due, bOnline: false })).toBe(false);
    expect(isSyncNudgeDue({ ...due, bZen: true })).toBe(false);
    expect(isSyncNudgeDue({ ...due, bBest: false })).toBe(false);
    // A "best" among the first solves of a session does not count.
    expect(isSyncNudgeDue({ ...due, nSessionSolvesBefore: 24 })).toBe(false);
    expect(isSyncNudgeDue({ ...due, nFirstUseAt: N_NOW - 7 * N_DAY_MS + 1 })).toBe(false);
    expect(isSyncNudgeDue({ ...due, nFirstUseAt: 0 })).toBe(false);
  });

  it("comes back at the earliest 30 days after it was shown and never after three Not now", () => {
    expect(isSyncNudgeDue({ ...due, state: { nShownAt: N_NOW - 30 * N_DAY_MS + 1, nDismissed: 1 } })).toBe(false);
    expect(isSyncNudgeDue({ ...due, state: { nShownAt: N_NOW - 30 * N_DAY_MS, nDismissed: 2 } })).toBe(true);
    expect(isSyncNudgeDue({ ...due, state: { nShownAt: N_NOW - 300 * N_DAY_MS, nDismissed: 3 } })).toBe(false);
  });

  it("keeps a week away from the backup reminder, both ways", () => {
    expect(isSyncNudgeDue({ ...due, nBackupReminderAt: N_NOW + 6 * N_DAY_MS })).toBe(false);
    expect(isSyncNudgeDue({ ...due, nBackupReminderAt: N_NOW - 6 * N_DAY_MS })).toBe(false);
    expect(isSyncNudgeDue({ ...due, nBackupReminderAt: N_NOW + 7 * N_DAY_MS })).toBe(true);
    expect(isSyncNudgeDue({ ...due, nBackupReminderAt: N_NOW - 8 * N_DAY_MS })).toBe(true);
    expect(isNudgeRecent({ nShownAt: N_NOW - 6 * N_DAY_MS, nDismissed: 0 }, N_NOW)).toBe(true);
    expect(isNudgeRecent({ nShownAt: N_NOW - 7 * N_DAY_MS, nDismissed: 0 }, N_NOW)).toBe(false);
    expect(isNudgeRecent({ nShownAt: 0, nDismissed: 0 }, N_NOW)).toBe(false);
  });

  it("keeps its state in localStorage and survives broken storage", () => {
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (s: string) => m.get(s) ?? null, setItem: (s: string, v: string) => m.set(s, v) });
    expect(readNudgeState()).toEqual({ nShownAt: 0, nDismissed: 0 });
    markNudgeShown(N_NOW);
    markNudgeDismissed();
    markNudgeDismissed();
    expect(readNudgeState()).toEqual({ nShownAt: N_NOW, nDismissed: 2 });
    m.set("timeroni.syncNudge.v1", JSON.stringify({ nShownAt: -5, nDismissed: "x" }));
    expect(readNudgeState()).toEqual({ nShownAt: 0, nDismissed: 0 });

    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("localStorage", {
      getItem: () => "{broken",
      setItem: () => {
        throw new Error("full");
      },
    });
    expect(readNudgeState()).toEqual({ nShownAt: 0, nDismissed: 0 });
    expect(() => markNudgeShown(N_NOW)).not.toThrow();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
