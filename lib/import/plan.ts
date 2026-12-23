import { defaultSessionSettings, type Session, type Solve } from "@/lib/db/schema";
import type { ParsedImport } from "./parse";

/** What an import will do per session (shown before confirming, and as the result). */
interface ImportSessionSummary {
  sName: string;
  event: Session["event"];
  bNewSession: boolean;
  bKnownEvent: boolean;
  nNew: number;
  nDuplicates: number;
}

export interface ImportPlan {
  sessions: Session[];
  solves: Solve[];
  summary: ImportSessionSummary[];
  nInvalid: number;
}

export interface ImportDeps {
  nNow: number;
  createId: () => string;
}

/** Same solve without a shared id (spec): same second, same time, same scramble. */
export function solveKey(solve: { createdAt: number; timeMs: number; scramble: string }): string {
  return `${Math.floor(solve.createdAt / 1000)}|${solve.timeMs}|${solve.scramble}`;
}

/**
 * Works out the records to write. Duplicates are skipped: backup records by id (a stored record is
 * only replaced when the file's copy is newer, as for the write-ahead log; one in the trash that the backup
 * still has is brought back: that is what a backup is imported for), csTimer solves (no ids)
 * by solveKey against everything stored and everything earlier in the file. csTimer sessions go into an existing
 * session with the same name and event (so importing twice adds nothing), otherwise into a new one.
 */
export function planImport(parsed: ParsedImport, aExistingSessions: readonly Session[], aExistingSolves: readonly Solve[], deps: ImportDeps): ImportPlan {
  const mSessions = new Map(aExistingSessions.map((s) => [s.id, s]));
  const mSolves = new Map(aExistingSolves.map((s) => [s.id, s]));
  const keys = new Set(aExistingSolves.filter((s) => !s.deleted).map(solveKey));
  let nSortOrder = Math.max(0, ...aExistingSessions.map((s) => s.sortOrder));
  const sessions: Session[] = [];
  const solves: Solve[] = [];
  const summary: ImportSessionSummary[] = [];

  if (parsed.format === "backup") {
    for (const session of parsed.sessions) {
      const existing = mSessions.get(session.id);
      const bRestoreSession = existing !== undefined && existing.deleted && !session.deleted;
      if (bRestoreSession) sessions.push({ ...session, updatedAt: deps.nNow });
      else if (!existing || existing.updatedAt < session.updatedAt) sessions.push(session);
      const entry: ImportSessionSummary = { sName: session.name, event: session.event, bNewSession: !existing || bRestoreSession, bKnownEvent: true, nNew: 0, nDuplicates: 0 };
      for (const solve of parsed.solves) {
        if (solve.sessionId !== session.id) continue;
        // Backups carry ids: a solve is a duplicate when its id is stored already (and not older).
        const existingSolve = mSolves.get(solve.id);
        if (existingSolve && existingSolve.deleted && !solve.deleted) {
          // A newer date than the deletion, so it also wins on the other devices.
          const restored = { ...solve, updatedAt: deps.nNow };
          solves.push(restored);
          mSolves.set(solve.id, restored);
          entry.nNew++;
          continue;
        }
        if (existingSolve && existingSolve.updatedAt >= solve.updatedAt) {
          entry.nDuplicates++;
          continue;
        }
        solves.push(solve);
        mSolves.set(solve.id, solve);
        entry.nNew++;
      }
      summary.push(entry);
    }
    return { sessions, solves, summary, nInvalid: parsed.nInvalid };
  }

  const created: Session[] = [];
  for (const foreign of parsed.sessions) {
    let target = [...mSessions.values()].find((s) => !s.deleted && s.name === foreign.sName && s.event === foreign.event && s.type !== "compsim");
    const bNewSession = !target;
    if (!target) {
      // Solves with phases (Timeroni's own csTimer export): a multiphase session with that many phases.
      const nPhases = foreign.solves.reduce((n, s) => Math.max(n, s.phasesMs?.length ?? 0), 0);
      target = {
        id: deps.createId(),
        name: foreign.sName,
        event: foreign.event,
        ...(nPhases > 1 ? { type: "multiphase" as const, nPhases } : { type: "standard" as const }),
        settings: { ...defaultSessionSettings },
        sortOrder: ++nSortOrder,
        createdAt: deps.nNow,
        updatedAt: deps.nNow,
        deleted: false,
      };
      mSessions.set(target.id, target);
      created.push(target);
    }
    const entry: ImportSessionSummary = { sName: foreign.sName, event: foreign.event, bNewSession, bKnownEvent: foreign.bKnownEvent, nNew: 0, nDuplicates: 0 };
    for (const solve of foreign.solves) {
      const sKey = solveKey(solve);
      if (keys.has(sKey)) {
        entry.nDuplicates++;
        continue;
      }
      keys.add(sKey);
      solves.push({
        id: deps.createId(),
        sessionId: target.id,
        timeMs: solve.timeMs,
        penalty: solve.penalty,
        scramble: solve.scramble,
        event: foreign.event,
        ...(solve.comment ? { comment: solve.comment } : {}),
        ...(solve.phasesMs ? { phasesMs: solve.phasesMs } : {}),
        createdAt: solve.createdAt,
        updatedAt: deps.nNow,
        deleted: false,
      });
      entry.nNew++;
    }
    summary.push(entry);
  }
  // A new session is only created when something goes into it.
  const usedIds = new Set(solves.map((s) => s.sessionId));
  sessions.push(...created.filter((s) => usedIds.has(s.id)));
  return { sessions, solves, summary, nInvalid: parsed.nInvalid };
}
