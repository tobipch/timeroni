import { describe, expect, it, vi } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import { backupJson, csTimerJson, type ExportSession } from "@/lib/export/formats";
import { ImportError, N_IMPORT_MAX_BYTES, parseImport } from "@/lib/import/parse";
import { planImport, solveKey } from "@/lib/import/plan";

const N_T0 = Date.UTC(2024, 4, 1, 12, 0, 0);

function session(sName: string, patch: Partial<Session> = {}): Session {
  return {
    id: crypto.randomUUID(),
    name: sName,
    event: "333",
    type: "standard",
    settings: { nHoldMs: 500, bInspection: false, bManualEntry: false },
    sortOrder: 1,
    createdAt: N_T0,
    updatedAt: N_T0,
    deleted: false,
    ...patch,
  };
}

function solve(sSessionId: string, timeMs: number, patch: Partial<Solve> = {}): Solve {
  return { id: crypto.randomUUID(), sessionId: sSessionId, timeMs, penalty: "none", scramble: `S${timeMs}`, event: "333", createdAt: N_T0 + timeMs, updatedAt: N_T0, deleted: false, ...patch };
}

let nId = 0;
const deps = () => ({ nNow: N_T0 + 999_999, createId: () => `00000000-0000-4000-8000-${String(++nId).padStart(12, "0")}` });

function sample(): ExportSession[] {
  const a = session("Main");
  const b = session("Multi", { type: "multiphase", nPhases: 2, event: "333bf", bPinned: true });
  return [
    { session: a, solves: [solve(a.id, 1000), solve(a.id, 2000, { penalty: "plus2", comment: "c" }), solve(a.id, 3000, { deleted: true })] },
    { session: b, solves: [solve(b.id, 4000, { event: "333bf", phasesMs: [1500, 4000] })] },
  ];
}

describe("parseImport", () => {
  it("rejects files that are no JSON, too large or of an unknown kind", async () => {
    await expect(parseImport("{nope")).rejects.toThrow("not valid JSON");
    await expect(parseImport("[]")).rejects.toThrow("Unknown file format");
    await expect(parseImport("{}")).rejects.toThrow("no csTimer sessions");
    await expect(parseImport('{"format":"timeroni-backup","version":99,"sessions":[],"solves":[]}')).rejects.toThrow(ImportError);
    await expect(parseImport(" ".repeat(N_IMPORT_MAX_BYTES + 1))).rejects.toThrow("too large");
  });

  it("reads a Timeroni backup, skipping invalid records and solves of unknown sessions", async () => {
    const aSample = sample();
    const raw = JSON.parse(backupJson(aSample, N_T0)) as { sessions: unknown[]; solves: unknown[] };
    raw.sessions.push({ id: "x" });
    raw.solves.push({ ...aSample[0]?.solves[0], id: crypto.randomUUID(), sessionId: crypto.randomUUID() }, { id: 1 });
    const parsed = await parseImport(JSON.stringify(raw));
    expect(parsed.format).toBe("backup");
    if (parsed.format !== "backup") return;
    expect(parsed.sessions).toEqual(aSample.map((e) => e.session));
    expect(parsed.solves).toEqual(aSample.flatMap((e) => e.solves));
    expect(parsed.nInvalid).toBe(3);
  });

  it("reads csTimer exports: names and types (top level or opt), penalties, invalid rows", async () => {
    const sFile = JSON.stringify({
      session1: [
        [[0, 12345], "R U", "nice", 1714564800],
        [[2000, 9000], "F2", "", 1714564900],
        [[-1, 7000, 3000], "B", "", 1714565000, "extra"],
        [[5, 1000], "x", "", 1],
        "garbage",
      ],
      session2: [[[0, 1000], "R", "", 1714564800]],
      session10: "not an array",
      properties: { sessionData: JSON.stringify({ "1": { name: "Main", opt: { scrType: "222so" } }, "2": { name: 7, scrType: "weird" } }) },
    });
    const parsed = await parseImport(sFile);
    expect(parsed.format).toBe("cstimer");
    if (parsed.format !== "cstimer") return;
    expect(parsed.sessions.map((s) => [s.sName, s.event, s.bKnownEvent, s.solves.length])).toEqual([
      ["Main", "222", true, 3],
      ["7", "333", false, 1],
      ["Session 10", "333", true, 0],
    ]);
    expect(parsed.sessions[0]?.solves).toEqual([
      { timeMs: 12345, penalty: "none", scramble: "R U", comment: "nice", createdAt: 1714564800000 },
      { timeMs: 9000, penalty: "plus2", scramble: "F2", comment: "", createdAt: 1714564900000 },
      { timeMs: 7000, penalty: "dnf", scramble: "B", comment: "", createdAt: 1714565000000, phasesMs: [3000, 7000] },
    ]);
    expect(parsed.nInvalid).toBe(3);
  });

  it("a csTimer session with split points becomes a multiphase session that keeps the phases", async () => {
    const sFile = JSON.stringify({
      session1: [
        [[0, 40000, 25000, 10000], "R", "", 1714564800],
        [[0, 9000], "U", "", 1714564801],
      ],
      properties: { sessionData: JSON.stringify({ "1": { name: "BLD", scrType: "333ni" } }) },
    });
    const plan = planImport(await parseImport(sFile), [], [], deps());
    expect(plan.sessions.map((s) => [s.type, s.nPhases])).toEqual([["multiphase", 3]]);
    expect(plan.solves.map((s) => s.phasesMs)).toEqual([[10000, 25000, 40000], undefined]);
  });

  it("reads csTimer split points in any order, ignores ones outside the time", async () => {
    const sFile = JSON.stringify({
      session1: [
        [[0, 40000, 25000, 10000], "R", "", 1714564800],
        [[0, 40000, 10000, 25000], "U", "", 1714564801],
        [[0, 40000, 50000], "F", "", 1714564802],
        [[0, 40000, 1.5], "D", "", 1714564803],
      ],
    });
    const parsed = await parseImport(sFile);
    if (parsed.format !== "cstimer") throw new Error("not csTimer");
    expect(parsed.sessions[0]?.solves.map((s) => s.phasesMs)).toEqual([[10000, 25000, 40000], [10000, 25000, 40000], undefined, undefined]);
  });

  it("imports csTimer sessions without readable session data as 3x3", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const parsed = await parseImport(JSON.stringify({ session1: [], properties: { sessionData: "{broken" } }));
    expect(parsed.format === "cstimer" && parsed.sessions[0]).toEqual({ sName: "Session 1", event: "333", bKnownEvent: true, solves: [] });
  });
});

describe("planImport", () => {
  it("brings back what is in the trash but still in the backup", async () => {
    const aSample = sample();
    const aSolves = aSample.flatMap((e) => e.solves);
    // Deleted after the backup was made: a solve of "Main" and the whole session "Multi".
    const aStored = aSolves.map((s, i) => (i === 0 ? { ...s, deleted: true, updatedAt: N_T0 + 5000 } : s));
    const aSessions = aSample.map((e, i) => (i === 1 ? { ...e.session, deleted: true, updatedAt: N_T0 + 5000 } : e.session));
    const plan = planImport(await parseImport(backupJson(aSample, N_T0)), aSessions, aStored, deps());
    expect(plan.solves).toEqual([{ ...aSolves[0], updatedAt: N_T0 + 999_999 }]);
    expect(plan.sessions).toEqual([{ ...aSample[1]?.session, updatedAt: N_T0 + 999_999 }]);
    expect(plan.summary.map((e) => [e.bNewSession, e.nNew, e.nDuplicates])).toEqual([
      [false, 1, 2],
      [true, 0, 1],
    ]);
  });

  it("round trip: a backup imported into an empty store gives identical records", async () => {
    const aSample = sample();
    const plan = planImport(await parseImport(backupJson(aSample, N_T0)), [], [], deps());
    expect(plan.sessions).toEqual(aSample.map((e) => e.session));
    expect(plan.solves).toEqual(aSample.flatMap((e) => e.solves));
    expect(plan.summary.map((s) => [s.sName, s.bNewSession, s.nNew, s.nDuplicates])).toEqual([
      ["Main", true, 3, 0],
      ["Multi", true, 1, 0],
    ]);
  });

  it("importing the same backup again adds nothing; newer copies replace older ones", async () => {
    const aSample = sample();
    const aSessions = aSample.map((e) => e.session);
    const aSolves = aSample.flatMap((e) => e.solves);
    const again = planImport(await parseImport(backupJson(aSample, N_T0)), aSessions, aSolves, deps());
    expect(again.sessions).toEqual([]);
    expect(again.solves).toEqual([]);
    expect(again.summary.map((s) => s.nDuplicates)).toEqual([3, 1]);

    const first = aSample[0] as ExportSession;
    const newer: ExportSession[] = [{ session: { ...first.session, name: "Renamed", updatedAt: N_T0 + 5 }, solves: [{ ...(first.solves[0] as Solve), penalty: "dnf", updatedAt: N_T0 + 5 }] }];
    const plan = planImport(await parseImport(backupJson(newer, N_T0)), aSessions, aSolves, deps());
    expect(plan.sessions.map((s) => s.name)).toEqual(["Renamed"]);
    expect(plan.solves.map((s) => s.penalty)).toEqual(["dnf"]);
    expect(plan.summary[0]?.bNewSession).toBe(false);
  });

  it("backup solves are matched by id only (two solves may share second, time and scramble)", async () => {
    const aSample = sample();
    const aStored = aSample.flatMap((e) => e.solves);
    const other = session("Other");
    const copy: ExportSession[] = [{ session: other, solves: [{ ...(aStored[0] as Solve), id: crypto.randomUUID(), sessionId: other.id }] }];
    const plan = planImport(await parseImport(backupJson(copy, N_T0)), aSample.map((e) => e.session), aStored, deps());
    expect(plan.solves).toHaveLength(1);
    expect(plan.summary[0]).toMatchObject({ bNewSession: true, nNew: 1, nDuplicates: 0 });
  });

  it("csTimer: round trip of times, penalties, scrambles, comments and seconds", async () => {
    const aSample = sample().slice(0, 1);
    const plan = planImport(await parseImport(csTimerJson(aSample.map((e) => ({ ...e, solves: e.solves.filter((s) => !s.deleted) })))), [], [], deps());
    expect(plan.sessions).toHaveLength(1);
    expect(plan.sessions[0]).toMatchObject({ name: "Main", event: "333", type: "standard", deleted: false });
    const strip = (s: Solve) => ({ timeMs: s.timeMs, penalty: s.penalty, scramble: s.scramble, comment: s.comment, createdAt: Math.floor(s.createdAt / 1000) * 1000 });
    expect(plan.solves.map(strip)).toEqual((aSample[0] as ExportSession).solves.filter((s) => !s.deleted).map(strip));
    expect(plan.solves.every((s) => s.sessionId === plan.sessions[0]?.id)).toBe(true);
  });

  it("csTimer: merges into the session with the same name and event, skipping duplicates (also within the file)", async () => {
    const existing = session("Main");
    const stored = solve(existing.id, 1000, { createdAt: 1714564800000, scramble: "R U" });
    const sFile = JSON.stringify({
      session1: [
        [[0, 1000], "R U", "", 1714564800],
        [[0, 2000], "F", "", 1714564801],
        [[0, 2000], "F", "", 1714564801],
      ],
      session2: [[[0, 3000], "B", "", 1714564802]],
      session3: [],
      properties: { sessionData: JSON.stringify({ "1": { name: "Main", scrType: "333" }, "2": { name: "Main", scrType: "pyrso" }, "3": { name: "Empty" } }) },
    });
    const plan = planImport(await parseImport(sFile), [existing], [stored], deps());
    expect(plan.summary.map((s) => [s.sName, s.event, s.bNewSession, s.nNew, s.nDuplicates])).toEqual([
      ["Main", "333", false, 1, 2],
      ["Main", "pyram", true, 1, 0],
      ["Empty", "333", true, 0, 0],
    ]);
    // Only the new pyraminx session is created; the empty one is not.
    expect(plan.sessions.map((s) => [s.name, s.event, s.sortOrder])).toEqual([["Main", "pyram", 2]]);
    expect(plan.solves.map((s) => s.sessionId)).toEqual([existing.id, plan.sessions[0]?.id]);
  });

  it("csTimer: a second session with the same name goes into the one created for the first", async () => {
    const sFile = JSON.stringify({
      session1: [],
      session2: [[[0, 1000], "R", "", 1]],
      properties: { sessionData: JSON.stringify({ "1": { name: "A" }, "2": { name: "A" } }) },
    });
    const plan = planImport(await parseImport(sFile), [], [], deps());
    expect(plan.sessions).toHaveLength(1);
    expect(plan.solves[0]?.sessionId).toBe(plan.sessions[0]?.id);
  });

  it("solveKey uses whole seconds", () => {
    expect(solveKey({ createdAt: 1999, timeMs: 5, scramble: "R" })).toBe("1|5|R");
  });
});
