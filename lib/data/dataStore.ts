import * as z from "zod/mini";
import Dexie from "dexie";
import { N_REOPEN_MS, type OutboxEntry, type TimeroniDb } from "@/lib/db/database";
import {
  defaultSessionSettings,
  sessionSchema,
  sessionSettingsSchema,
  solveSchema,
  type ErrorLogEntry,
  type Session,
  type SessionSettings,
  type SessionType,
  type Solve,
} from "@/lib/db/schema";
import type { SolveWal } from "@/lib/db/wal";
import type { ParsedImport } from "@/lib/import/parse";
import { planImport, type ImportPlan } from "@/lib/import/plan";
import { countError, countSignal, noteDelete, notePenalty } from "@/lib/signals/collect";
import { validRecord, type WireRecord } from "@/lib/sync/protocol";
import { A_EVENT_IDS, type EventId } from "@/lib/scramble/events";
import { forEachSliced } from "@/lib/platform/slices";
import { nextRoundId } from "@/lib/stats/compsim";
import type { Penalty } from "@/lib/timer/time";

/*
 * Local-first data layer. IndexedDB (Dexie) is the source of truth; this class
 * keeps the active session in memory and applies changes only after the
 * transaction committed. Solve writes go through a localStorage write-ahead log
 * and, if IndexedDB fails, stay in a pending queue that is retried until saved.
 */

export interface QuarantineEntry {
  sTable: string;
  sId: string | null;
  sIssue: string;
}

export type DataStatus = "loading" | "ready" | "failed";

/** Sync state per device: the account the outbox belongs to and the last server revision seen. */
export interface SyncState {
  sUserId: string | null;
  nLastRev: number;
}

const syncStateSchema = z.object({ sUserId: z.nullable(z.string()), nLastRev: z.number().check(z.int(), z.gte(0)) });
const S_SYNC_META_KEY = "sync";
const S_DEFAULT_SESSION_KEY = "defaultSessionId";

/** An outbox entry with the record to upload (null: gone or invalid; dropped after the next round). */
export interface OutboxItem {
  sKey: string;
  record: WireRecord | null;
}

export interface DataSnapshot {
  status: DataStatus;
  sFatalError: string | null;
  /** Non-deleted sessions sorted by sortOrder. */
  sessions: readonly Session[];
  deletedSessions: readonly Session[];
  activeSession: Session | null;
  /** Active session, non-deleted, newest first. */
  solves: readonly Solve[];
  /** Active session, soft-deleted (trash), newest first. */
  deletedSolves: readonly Solve[];
  /** Records not yet committed to IndexedDB. */
  pending: readonly Solve[];
  quarantine: readonly QuarantineEntry[];
  sWriteError: string | null;
  bPersisted: boolean | null;
  /**
   * False while only the newest solves of the active session are loaded (start-up with many solves:
   * the timer is usable at once, the rest follows). Whole-session values (count, bests, PB checks)
   * must wait for true.
   */
  bSolvesComplete: boolean;
}

/** What a merge moved, for its undo. */
export interface SessionMerge {
  sTargetId: string;
  /** Per merged session: the ids of its solves (also those in the trash). */
  aSources: readonly { sId: string; aSolveIds: readonly string[] }[];
  /** The session that was open, if it was merged into the target. */
  sActiveSourceId: string | null;
}

export interface NewSolveInput {
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  phasesMs?: number[];
  /** Scramble type of the scramble that was used (none = WCA). */
  scrambleType?: string;
  multi?: { solved: number; attempted: number };
  comment?: string;
}

export interface NewSessionInput {
  name: string;
  event: EventId;
  type: SessionType;
  nPhases?: number;
  scrambleType?: string;
}

interface LegacySettings {
  event: EventId;
  settings: SessionSettings;
}

export interface DataStoreDeps {
  db: TimeroniDb;
  wal: SolveWal;
  now?: () => number;
  createId?: () => string;
  schedule?: (fn: () => void, nMs: number) => unknown;
  /** Phase 1 settings, used once for the first session. */
  readLegacySettings?: () => Partial<LegacySettings>;
  readActiveSessionId?: () => string | null;
  writeActiveSessionId?: (sId: string) => void;
  requestPersist?: () => Promise<boolean | null>;
  channel?: BroadcastChannel | null;
}

const A_LOST_CONNECTION = ["UnknownError", "DatabaseClosedError", "OpenFailedError", "AbortError"];
const A_PENDING_RETRY_MS = [1000, 3000, 10000, 30000] as const;
const N_ERROR_LOG_MAX = 100;

const emptySnapshot: DataSnapshot = {
  status: "loading",
  sFatalError: null,
  sessions: [],
  deletedSessions: [],
  activeSession: null,
  solves: [],
  deletedSolves: [],
  pending: [],
  quarantine: [],
  sWriteError: null,
  bPersisted: null,
  bSolvesComplete: false,
};

/** Solves of the active session read first at start-up (enough for the timer's ao100 and recent times). */
export const N_FIRST_SOLVES = 200;

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // Dexie appends the inner error on further lines; the first line is enough for the UI.
  const nNewline = error.message.indexOf("\n");
  const sMessage = nNewline === -1 ? error.message : error.message.slice(0, nNewline);
  return error.name && error.name !== "Error" ? `${error.name}: ${sMessage}` : sMessage;
}

function issuesOf(error: { issues: readonly { message: string }[] }): string {
  return error.issues.map((issue) => issue.message).join("; ");
}

function outboxEntries(kind: OutboxEntry["kind"], aRecords: readonly { id: string }[]): OutboxEntry[] {
  return aRecords.map((r) => ({ key: `${kind}:${r.id}`, kind, id: r.id }));
}

function byCreatedDesc(a: Solve, b: Solve): number {
  return b.createdAt - a.createdAt;
}

/** Validates stored solves in short slices, so a large session never blocks the main thread. */
async function parseSolves(aRows: readonly unknown[], onInvalid?: (row: unknown, sIssue: string) => void): Promise<Solve[]> {
  const aSolves: Solve[] = [];
  await forEachSliced(aRows, (row) => {
    const parsed = solveSchema.safeParse(row);
    if (parsed.success) aSolves.push(parsed.data);
    else onInvalid?.(row, issuesOf(parsed.error));
  });
  return aSolves;
}

/** Records per write of an import: one write of thousands of records blocks the main thread while they are copied. */
const N_WRITE_ROWS = 500;

/** Rows per read of a large session: one read of thousands of rows blocks the main thread while they are copied. */
export const N_READ_ROWS = 1000;

/** Equal content of two records (plain JSON data; a missing key and undefined count as equal). */
function sameRecord(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((sKey) => sameRecord(x[sKey], y[sKey]));
}

export class DataStore {
  private deps: Required<Omit<DataStoreDeps, "channel">> & { channel: BroadcastChannel | null };
  private snapshot: DataSnapshot = emptySnapshot;
  private listeners = new Set<() => void>();
  private mSessions = new Map<string, Session>();
  private mSolves = new Map<string, Solve>();
  private mPending = new Map<string, Solve>();
  /** Records handed to IndexedDB but not committed yet. */
  private mInFlight = new Map<string, Solve>();
  /** Solves committed while a read of the active session is under way (one map per read). */
  private loadWrites = new Set<Map<string, Solve>>();
  /** Known solve counts of sessions (without the trash); an entry is dropped when its session's solves change. */
  private mCounts = new Map<string, number>();
  /** Grows with every dropped count, so a count read before the change is not kept. */
  private nCountsVersion = 0;
  private nLoads = 0;
  private nLoadApplied = 0;
  private quarantine: QuarantineEntry[] = [];
  private loggedQuarantine = new Set<string>();
  private sActiveId: string | null = null;
  private nRetry = 0;
  private bRetryScheduled = false;
  private bPaused = false;
  private bReloadWanted = false;
  private sWriteError: string | null = null;
  private bPersisted: boolean | null = null;
  private bSolvesComplete = false;
  private memoryLog: ErrorLogEntry[] = [];
  private nLastNow = 0;

  constructor(deps: DataStoreDeps) {
    this.deps = {
      now: Date.now,
      createId: () => crypto.randomUUID(),
      schedule: (fn, nMs) => setTimeout(fn, nMs),
      readLegacySettings: () => ({}),
      readActiveSessionId: () => null,
      writeActiveSessionId: () => undefined,
      requestPersist: async () => null,
      ...deps,
      channel: deps.channel ?? null,
    };
    this.deps.channel?.addEventListener("message", () => this.onRemoteChange());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): DataSnapshot => this.snapshot;

  // ---------------------------------------------------------------- lifecycle

  async init(): Promise<void> {
    try {
      await this.deps.db.open();
      await this.loadSessions();
      if (this.mSessions.size === 0 || this.visibleSessions().length === 0) await this.createDefaultSession();
      this.sActiveId = this.pickActiveSessionId(this.deps.readActiveSessionId());
      await this.replayWal();
      // The newest solves first, so the timer and its scramble do not wait for a large session.
      await this.loadActiveSolves(N_FIRST_SOLVES);
      this.emit("ready");
    } catch (error: unknown) {
      const sMessage = messageOf(error);
      this.logError("storage", `Could not open the database: ${sMessage}`);
      this.snapshot = { ...this.snapshot, status: "failed", sFatalError: sMessage };
      this.notify();
      return;
    }
    if (!this.bSolvesComplete) {
      try {
        await this.loadActiveSolves();
      } catch (error: unknown) {
        this.reportWriteError("Loading the session", error);
      }
      this.emit();
    }
    void this.deps.requestPersist().then((bPersisted) => {
      this.bPersisted = bPersisted;
      this.emit();
    });
  }

  /** Defers reloads triggered by other tabs (call while a solve is running). */
  pause(): void {
    this.bPaused = true;
  }

  resume(): void {
    this.bPaused = false;
    if (this.bReloadWanted) {
      this.bReloadWanted = false;
      void this.reloadFromDb();
    }
  }

  // ---------------------------------------------------------------- solves

  /**
   * Saves a new solve in the active session. Resolves with the record and
   * whether it is committed; uncommitted records are retried automatically.
   */
  /** A new solve in the active session, or in the given one (Cube Battle times, user request). */
  async addSolve(input: NewSolveInput, sSessionId?: string): Promise<{ solve: Solve; bSaved: boolean } | null> {
    const target = sSessionId === undefined ? undefined : this.mSessions.get(sSessionId);
    const session = sSessionId === undefined ? this.activeSession() : target && !target.deleted ? target : null;
    if (!session) return null;
    const nNow = this.now();
    const solve: Solve = {
      id: this.deps.createId(),
      sessionId: session.id,
      timeMs: input.timeMs,
      penalty: input.penalty,
      scramble: input.scramble,
      event: session.event,
      ...(input.phasesMs ? { phasesMs: input.phasesMs } : {}),
      ...(input.scrambleType ? { scrambleType: input.scrambleType } : {}),
      ...(input.multi ? { multi: { ...input.multi } } : {}),
      ...(input.comment ? { comment: input.comment } : {}),
      ...(session.type === "compsim"
        ? { roundId: nextRoundId(this.solvesIncludingUnsaved(session.id), session.event, this.deps.createId) }
        : {}),
      createdAt: nNow,
      updatedAt: nNow,
      deleted: false,
    };
    const bSaved = await this.commitSolves([solve]);
    return { solve, bSaved };
  }

  /** `known`: the solve as it was saved, for one outside the active session (Playground solves). */
  async setPenalty(sId: string, penalty: Penalty, known?: Solve): Promise<boolean> {
    const solve = this.mSolves.get(sId);
    if (solve) notePenalty(sId, solve.penalty, penalty, this.deps.now());
    return this.patchSolves([sId], () => ({ penalty }), known);
  }

  /** One penalty for many solves, in one transaction. */
  async setPenalties(aIds: readonly string[], penalty: Penalty): Promise<boolean> {
    return this.patchSolves(aIds, () => ({ penalty }));
  }

  /** A resumed solve ends with a new time (user request: pause and resume a solve). */
  async setResult(sId: string, nTimeMs: number, penalty: Penalty): Promise<boolean> {
    return this.patchSolves([sId], () => ({ timeMs: nTimeMs, penalty }));
  }

  async setComment(sId: string, sComment: string): Promise<boolean> {
    const sTrimmed = sComment.trim().slice(0, 500);
    return this.patchSolves([sId], () => ({ comment: sTrimmed === "" ? undefined : sTrimmed }));
  }

  async deleteSolves(aIds: readonly string[]): Promise<boolean> {
    const solve = aIds.length === 1 ? this.mSolves.get(aIds[0] as string) : undefined;
    if (solve) noteDelete(solve, this.deps.now());
    return this.patchSolves(aIds, () => ({ deleted: true }));
  }

  async restoreSolves(aIds: readonly string[]): Promise<boolean> {
    return this.patchSolves(aIds, () => ({ deleted: false }));
  }

  /** Moves solves to another session; comp sim round membership does not carry over. */
  async moveSolves(aIds: readonly string[], sTargetSessionId: string): Promise<boolean> {
    if (!this.mSessions.has(sTargetSessionId)) return false;
    return this.patchSolves(aIds, () => ({ sessionId: sTargetSessionId, roundId: undefined }));
  }

  /**
   * Permanently removes what the trash shows: the active session's soft-deleted solves and the deleted
   * sessions (with their solves). Trashed solves of other sessions stay; they are only listed (and can only
   * be restored) when their own session is open. With a sync account, deletions not uploaded yet stay in
   * the outbox as tombstones; otherwise the server and the other devices would keep these records.
   */
  async emptyTrash(): Promise<boolean> {
    const { db } = this.deps;
    const sActiveId = this.sActiveId;
    return this.write("Emptying the trash", async () => {
      const aDeletedSessionIds = [...this.mSessions.values()].filter((s) => s.deleted).map((s) => s.id);
      const bSynced = (await this.getSyncState()).sUserId !== null;
      await db.transaction("rw", db.solves, db.sessions, db.outbox, async () => {
        if (bSynced) await this.keepTombstones(sActiveId, aDeletedSessionIds);
        if (sActiveId !== null) {
          await db.solves
            .where("[sessionId+createdAt]")
            .between([sActiveId, Dexie.minKey], [sActiveId, Dexie.maxKey])
            .filter((row: unknown) => isRecordDeleted(row))
            .delete();
        }
        for (const sSessionId of aDeletedSessionIds) {
          await db.solves.where("[sessionId+createdAt]").between([sSessionId, Dexie.minKey], [sSessionId, Dexie.maxKey]).delete();
        }
        await db.sessions.bulkDelete(aDeletedSessionIds);
      });
      for (const sId of aDeletedSessionIds) this.mSessions.delete(sId);
      for (const solve of [...this.mSolves.values()]) if (solve.deleted) this.mSolves.delete(solve.id);
    });
  }

  /** Puts the deleted records that still wait for their upload into their outbox entries (inside emptyTrash's transaction). */
  private async keepTombstones(sActiveId: string | null, aDeletedSessionIds: readonly string[]): Promise<void> {
    const { db } = this.deps;
    const mDeleted = new Map<string, Solve | Session>();
    for (const session of await db.sessions.bulkGet([...aDeletedSessionIds])) if (session?.deleted) mDeleted.set(`session:${session.id}`, session);
    if (sActiveId !== null) {
      const aSolves = await db.solves
        .where("[sessionId+createdAt]")
        .between([sActiveId, Dexie.minKey], [sActiveId, Dexie.maxKey])
        .filter((row: unknown) => isRecordDeleted(row))
        .toArray();
      for (const solve of aSolves) mDeleted.set(`solve:${solve.id}`, solve);
    }
    const aEntries = await db.outbox.bulkGet([...mDeleted.keys()]);
    await db.outbox.bulkPut(aEntries.flatMap((entry) => (entry ? [{ ...entry, tombstone: mDeleted.get(entry.key) }] : [])));
  }

  /** Retries pending writes now (button in the error banner). */
  retryPending(): void {
    this.nRetry = 0;
    void this.flushPending();
  }

  dismissWriteError(): void {
    this.sWriteError = null;
    this.emit();
  }

  // ---------------------------------------------------------------- sessions

  async setActiveSession(sId: string): Promise<void> {
    const session = this.mSessions.get(sId);
    if (!session || session.deleted || sId === this.sActiveId) return;
    this.sActiveId = sId;
    this.deps.writeActiveSessionId(sId);
    try {
      // The newest solves first (as at start-up): the switch shows at once, however large the session is.
      await this.loadActiveSolves(N_FIRST_SOLVES);
      if (this.sActiveId !== sId) return;
      if (!this.bSolvesComplete) {
        this.emit();
        await this.loadActiveSolves();
      }
    } catch (error: unknown) {
      this.reportWriteError("Loading the session", error);
    }
    if (this.sActiveId === sId) this.emit();
  }

  async createSession(input: NewSessionInput): Promise<Session | null> {
    const parsed = sessionSchema.safeParse(this.buildSession(input));
    if (!parsed.success) {
      this.reportWriteError("Creating the session", new Error(issuesOf(parsed.error)));
      return null;
    }
    const session = parsed.data;
    const bOk = await this.write("Creating the session", async () => {
      await this.storeSessions([session]);
      this.mSessions.set(session.id, session);
    });
    return bOk ? session : null;
  }

  async updateSession(
    sId: string,
    patch: Partial<Pick<Session, "name" | "event" | "nPhases" | "bPinned" | "scrambleType" | "stats">> & { settings?: Partial<SessionSettings> },
  ): Promise<boolean> {
    const existing = this.mSessions.get(sId);
    if (!existing) return false;
    const next: Session = { ...existing, ...patch, settings: { ...existing.settings, ...patch.settings }, updatedAt: this.now() };
    // "scrambleType: undefined" in the patch means WCA again: no key at all, so it does not linger.
    if (next.scrambleType === undefined) delete next.scrambleType;
    if (next.stats === undefined) delete next.stats;
    const parsed = sessionSchema.safeParse(next);
    if (!parsed.success) {
      this.reportWriteError("Updating the session", new Error(issuesOf(parsed.error)));
      return false;
    }
    return this.putSessions([parsed.data], "Updating the session");
  }

  /** Number of non-deleted solves per session (Sessions tab cards); the active one comes from memory, the others are counted once. */
  async getSolveCounts(): Promise<Record<string, number>> {
    const aEntries = [...this.mSessions.values()].filter((s) => !s.deleted).map(async ({ id }): Promise<[string, number]> => {
      if (id === this.sActiveId && this.bSolvesComplete) return [id, this.snapshot.solves.length];
      const nKnown = this.mCounts.get(id);
      if (nKnown !== undefined) return [id, nKnown];
      const nVersion = this.nCountsVersion;
      // Bulk reads: a filtered count steps through the rows one by one, several times slower.
      const aRows = await this.readRows(id);
      const nCount = aRows.reduce<number>((n, row) => (isRecordDeleted(row) ? n : n + 1), 0);
      if (nVersion === this.nCountsVersion) this.mCounts.set(id, nCount);
      return [id, nCount];
    });
    return Object.fromEntries(await Promise.all(aEntries));
  }

  /** Solves of these sessions changed (none given: of any session). */
  private dropCounts(aSessionIds?: readonly (string | null)[]): void {
    this.nCountsVersion++;
    if (!aSessionIds) this.mCounts.clear();
    else for (const sId of aSessionIds) if (sId !== null) this.mCounts.delete(sId);
  }

  /** createdAt of each session's newest solve (not in the trash); sessions without solves are left out. */
  async getLastSolveTimes(): Promise<Record<string, number>> {
    const mLast: Record<string, number> = {};
    for (const session of this.mSessions.values()) {
      if (session.deleted) continue;
      const row: { createdAt?: unknown } | undefined = await this.deps.db.solves
        .where("[sessionId+createdAt]")
        .between([session.id, Dexie.minKey], [session.id, Dexie.maxKey])
        .reverse()
        .filter((r: { deleted?: unknown }) => r.deleted !== true)
        .first();
      if (typeof row?.createdAt === "number") mLast[session.id] = row.createdAt;
    }
    return mLast;
  }

  /**
   * All valid solves of a session, oldest first, including those in the trash (exports filter them
   * per format). Invalid rows are skipped (they are listed in the quarantine when the session is open).
   */
  async getSessionSolves(sSessionId: string): Promise<Solve[]> {
    return parseSolves(await this.readRows(sSessionId));
  }

  /** A session's stored rows, oldest first: one consistent read in pages of N_READ_ROWS, so input gets through in between. */
  private async readRows(sSessionId: string, nSince?: number): Promise<unknown[]> {
    try {
      return await this.readRowsOnce(sSessionId, nSince);
    } catch (error: unknown) {
      // iOS Safari lost its connection to the database: it is opened again, so one more try. Not inside a
      // transaction: that one is over.
      if (Dexie.currentTransaction || !(error instanceof Error) || !A_LOST_CONNECTION.includes(error.name)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2 * N_REOPEN_MS));
      return this.readRowsOnce(sSessionId, nSince);
    }
  }

  private async readRowsOnce(sSessionId: string, nSince?: number): Promise<unknown[]> {
    const { db } = this.deps;
    return db.transaction("r", db.solves, async () => {
      const mRows = new Map<unknown, unknown>();
      let from: unknown = nSince ?? Dexie.minKey;
      let nLimit = N_READ_ROWS;
      for (;;) {
        const aPage: { id: unknown; createdAt: unknown }[] = await db.solves.where("[sessionId+createdAt]").between([sSessionId, from], [sSessionId, Dexie.maxKey], true, true).limit(nLimit).toArray();
        for (const row of aPage) mRows.set(row.id, row);
        if (aPage.length < nLimit) return [...mRows.values()];
        // The next page starts with the last time again (several solves may share it); a page full of one time grows.
        const last = aPage[aPage.length - 1]?.createdAt;
        nLimit = last === from ? nLimit * 2 : N_READ_ROWS;
        from = last;
      }
    });
  }

  /**
   * Non-deleted solves of the given sessions created at or after nSince (any order): goals count today's
   * solves of their linked sessions. The active session comes from memory (it may hold unsaved changes).
   */
  async getSolvesSince(aSessionIds: readonly string[], nSince: number): Promise<Solve[]> {
    const aOut: Solve[] = [];
    for (const sId of new Set(aSessionIds)) {
      const session = this.mSessions.get(sId);
      if (!session || session.deleted) continue;
      if (sId === this.sActiveId && this.bSolvesComplete) {
        aOut.push(...this.snapshot.solves.filter((s) => s.createdAt >= nSince));
        continue;
      }
      for (const solve of await parseSolves(await this.readRows(sId, nSince))) if (!solve.deleted) aOut.push(solve);
    }
    return aOut;
  }

  /** Non-deleted solves of every non-deleted session (daily stats over all sessions). */
  async getAllSolves(): Promise<Solve[]> {
    const aIds = [...this.mSessions.values()].filter((s) => !s.deleted).map((s) => s.id);
    return this.getSolvesSince(aIds, 0);
  }

  /** What importing a parsed file would do (duplicates checked against everything stored). */
  async planImport(parsed: ParsedImport): Promise<ImportPlan> {
    const aSolves = await parseSolves(await this.deps.db.solves.toArray());
    return planImport(parsed, [...this.mSessions.values()], aSolves, { nNow: this.now(), createId: this.deps.createId });
  }

  /**
   * Imports a parsed file in one transaction (all or nothing); null if writing failed. The records are written in
   * parts, so the page stays alive; onProgress gets the written share (0..1).
   */
  async importData(parsed: ParsedImport, onProgress?: (nShare: number) => void): Promise<ImportPlan | null> {
    const plan = await this.planImport(parsed);
    const { db } = this.deps;
    const bOk = await this.write("Importing", async () => {
      await db.transaction("rw", db.sessions, db.solves, db.outbox, async () => {
        await db.sessions.bulkPut(plan.sessions);
        await db.outbox.bulkPut(outboxEntries("session", plan.sessions));
        for (let i = 0; i < plan.solves.length; i += N_WRITE_ROWS) {
          const aPart = plan.solves.slice(i, i + N_WRITE_ROWS);
          await Promise.all([db.solves.bulkPut(aPart), db.outbox.bulkPut(outboxEntries("solve", aPart))]);
          onProgress?.((i + aPart.length) / plan.solves.length);
        }
      });
      this.dropCounts();
      await this.loadSessions();
      await this.loadActiveSolves();
    });
    return bOk ? plan : null;
  }

  // ---------------------------------------------------------------- sync

  /** True while a solve runs (pause()): the sync must not apply anything then. */
  isPaused(): boolean {
    return this.bPaused;
  }

  async getSyncState(): Promise<SyncState> {
    const parsed = syncStateSchema.safeParse((await this.deps.db.meta.get(S_SYNC_META_KEY))?.value);
    return parsed.success ? parsed.data : { sUserId: null, nLastRev: 0 };
  }

  async setSyncState(state: SyncState): Promise<void> {
    await this.deps.db.meta.put({ key: S_SYNC_META_KEY, value: state });
  }

  async countOutbox(): Promise<number> {
    return this.deps.db.outbox.count();
  }

  /** Marks every stored session and solve for upload (first sync of an account on this device). */
  async markAllDirty(): Promise<void> {
    const { db } = this.deps;
    await db.transaction("rw", db.sessions, db.solves, db.outbox, async () => {
      const aSessionIds = (await db.sessions.toCollection().primaryKeys()) as string[];
      const aSolveIds = (await db.solves.toCollection().primaryKeys()) as string[];
      await db.outbox.bulkPut([...outboxEntries("session", aSessionIds.map((id) => ({ id }))), ...outboxEntries("solve", aSolveIds.map((id) => ({ id })))]);
    });
  }

  /** Up to nMax outbox entries with their current records (null when the record is gone or invalid). */
  async readOutbox(nMax: number): Promise<OutboxItem[]> {
    const { db } = this.deps;
    const aEntries = await db.outbox.limit(nMax).toArray();
    // A tombstone stands in for a record that is gone; a stored record (imported again) comes later and wins.
    const tombstones = (kind: OutboxEntry["kind"]): unknown[] => aEntries.flatMap((e) => (e.kind === kind && e.tombstone ? [e.tombstone] : []));
    const aSessionRows: unknown[] = [...tombstones("session"), ...(await db.sessions.bulkGet(aEntries.filter((e) => e.kind === "session").map((e) => e.id)))];
    const aSolveRows: unknown[] = [...tombstones("solve"), ...(await db.solves.bulkGet(aEntries.filter((e) => e.kind === "solve").map((e) => e.id)))];
    const mRecords = new Map<string, WireRecord>();
    for (const row of aSessionRows) {
      const parsed = sessionSchema.safeParse(row);
      if (parsed.success) mRecords.set(`session:${parsed.data.id}`, { kind: "session", id: parsed.data.id, updatedAt: parsed.data.updatedAt, deleted: parsed.data.deleted, data: parsed.data });
    }
    for (const row of aSolveRows) {
      const parsed = solveSchema.safeParse(row);
      if (parsed.success) mRecords.set(`solve:${parsed.data.id}`, { kind: "solve", id: parsed.data.id, updatedAt: parsed.data.updatedAt, deleted: parsed.data.deleted, data: parsed.data });
    }
    return aEntries.map((e) => ({ sKey: e.key, record: mRecords.get(e.key) ?? null }));
  }

  /** After the server confirmed: removes entries whose record has not changed since it was read. */
  async clearOutbox(aSent: readonly OutboxItem[]): Promise<void> {
    const { db } = this.deps;
    const split = (item: OutboxItem) => {
      const nColon = item.sKey.indexOf(":");
      return { sKind: item.sKey.slice(0, nColon), sId: item.sKey.slice(nColon + 1) };
    };
    await db.transaction("rw", db.sessions, db.solves, db.outbox, async () => {
      const aSessions: unknown[] = await db.sessions.bulkGet(aSent.filter((x) => split(x).sKind === "session").map((x) => split(x).sId));
      const aSolves: unknown[] = await db.solves.bulkGet(aSent.filter((x) => split(x).sKind === "solve").map((x) => split(x).sId));
      const mUpdatedAt = new Map<string, unknown>();
      // Deleted for good while the request was under way: the tombstone still has to be uploaded.
      for (const entry of await db.outbox.bulkGet(aSent.map((x) => x.sKey))) if (entry?.tombstone) mUpdatedAt.set(entry.key, entry.tombstone.updatedAt);
      for (const [sKind, aRows] of [["session", aSessions], ["solve", aSolves]] as const) {
        for (const row of aRows) {
          if (typeof row === "object" && row !== null && "id" in row) mUpdatedAt.set(`${sKind}:${String((row as { id: unknown }).id)}`, (row as { updatedAt?: unknown }).updatedAt);
        }
      }
      // Gone, invalid, or unchanged since it was read: uploaded (or nothing to upload).
      const aDone = aSent.filter((item) => !mUpdatedAt.has(item.sKey) || item.record === null || mUpdatedAt.get(item.sKey) === item.record.updatedAt);
      await db.outbox.bulkDelete(aDone.map((item) => item.sKey));
    });
  }


  /**
   * Applies records from the server. Records with a local change not uploaded yet are skipped (the
   * server decides when they are pushed); deleted records that do not exist here are not added. Records
   * stored here with the same content (the server returns every upload) change nothing: no write, no
   * re-render, no reload of the session (that blocked the timer a few seconds after every solve).
   * Returns false if writing failed.
   */
  async applyRemote(aRecords: readonly WireRecord[]): Promise<boolean> {
    const aSessions: Session[] = [];
    const aSolves: Solve[] = [];
    for (const raw of aRecords) {
      if (raw.kind === "settings") continue;
      const record = validRecord(raw);
      if (!record) {
        this.logError("sync", `Invalid ${raw.kind} record ${raw.id} from the server skipped.`);
        continue;
      }
      if (record.kind === "session") aSessions.push(record.data as Session);
      else aSolves.push(record.data as Solve);
    }
    if (aSessions.length === 0 && aSolves.length === 0) return true;
    let aPutSessions: Session[] = [];
    let aPutSolves: Solve[] = [];
    const setCountIds = new Set<string>();
    // What this store commits meanwhile is newer than the records from the server.
    const mWritten = new Map<string, Solve>();
    this.loadWrites.add(mWritten);
    const { db } = this.deps;
    const store = () =>
      db.transaction("rw", db.sessions, db.solves, db.outbox, async () => {
        // Bulk reads only: many single awaits inside one transaction let IndexedDB commit it early.
        const aDirty = await db.outbox.bulkGet([...aSessions.map((x) => `session:${x.id}`), ...aSolves.map((x) => `solve:${x.id}`)]);
        const dirty = new Set(aDirty.flatMap((e) => (e ? [e.key] : [])));
        const aLocalSessions = await db.sessions.bulkGet(aSessions.map((x) => x.id));
        const aLocalSolves = await db.solves.bulkGet(aSolves.map((x) => x.id));
        // Skipped: records with a local change not uploaded yet, and deletions of records this device never had.
        aPutSessions = aSessions.filter((x, i) => !dirty.has(`session:${x.id}`) && (!x.deleted || aLocalSessions[i] !== undefined) && !sameRecord(x, aLocalSessions[i]));
        aPutSolves = aSolves.filter((x, i) => !dirty.has(`solve:${x.id}`) && (!x.deleted || aLocalSolves[i] !== undefined) && !sameRecord(x, aLocalSolves[i]));
        for (const solve of [...aPutSolves, ...aLocalSolves]) if (solve) setCountIds.add(solve.sessionId);
        await db.sessions.bulkPut(aPutSessions);
        await db.solves.bulkPut(aPutSolves);
      });
    try {
      await store();
      if (aPutSessions.length === 0 && aPutSolves.length === 0) return true;
      return await this.write("Applying synced changes", async () => {
        this.dropCounts([...setCountIds]);
        const sActiveId = this.sActiveId;
        if (aPutSessions.length > 0) {
          await this.loadSessions();
          if (this.mSessions.size === 0 || this.visibleSessions().length === 0) await this.createDefaultSession();
          this.sActiveId = this.pickActiveSessionId(this.sActiveId);
        }
        // A repaired record has to leave the quarantine list: only a full read knows.
        if (this.sActiveId !== sActiveId || this.quarantine.length > 0) await this.loadActiveSolves();
        else this.applyToCache(aPutSolves.filter((solve) => !mWritten.has(solve.id)));
      });
    } catch (error: unknown) {
      this.reportWriteError("Applying synced changes", error);
      return false;
    } finally {
      this.loadWrites.delete(mWritten);
    }
  }

  /**
   * After the first sync of an account: the "Session 1" this device created for itself is deleted
   * (soft, so the deletion syncs too) if it is still untouched - no solves, never changed - and the
   * account brought other sessions. Otherwise every new device would add an empty "Session 1".
   * Returns true if it was deleted.
   */
  async dropUnusedDefaultSession(): Promise<boolean> {
    const { db } = this.deps;
    const sId = (await db.meta.get(S_DEFAULT_SESSION_KEY))?.value;
    if (typeof sId !== "string") return false;
    await db.meta.delete(S_DEFAULT_SESSION_KEY);
    const session = this.mSessions.get(sId);
    if (!session || session.deleted || session.updatedAt !== session.createdAt) return false;
    if (!this.visibleSessions().some((s) => s.id !== sId)) return false;
    const nSolves = await db.solves.where("[sessionId+createdAt]").between([sId, Dexie.minKey], [sId, Dexie.maxKey]).count();
    if (nSolves > 0) return false;
    return this.deleteSession(sId);
  }

  /** Soft delete; the last remaining session cannot be deleted. */
  async deleteSession(sId: string): Promise<boolean> {
    const existing = this.mSessions.get(sId);
    if (!existing || existing.deleted || this.visibleSessions().length <= 1) return false;
    const bOk = await this.putSessions([{ ...existing, deleted: true, updatedAt: this.now() }], "Deleting the session");
    if (bOk && sId === this.sActiveId) {
      const next = this.visibleSessions()[0];
      if (next) await this.setActiveSession(next.id);
    }
    return bOk;
  }

  async restoreSession(sId: string): Promise<boolean> {
    const existing = this.mSessions.get(sId);
    if (!existing?.deleted) return false;
    return this.putSessions([{ ...existing, deleted: false, updatedAt: this.now() }], "Restoring the session");
  }

  /**
   * Merges sessions into the target, in one transaction (all or nothing): all their solves move there, also
   * the trashed and the unreadable ones, and the emptied sessions are soft-deleted. Rounds of comp sims stay
   * together (round ids are unique). Null if nothing was merged; the result undoes it (undoMerge).
   */
  async mergeSessions(sTargetId: string, aSourceIds: readonly string[]): Promise<SessionMerge | null> {
    const aSources = aSourceIds.flatMap((sId) => {
      const session = this.mSessions.get(sId);
      return session && !session.deleted && sId !== sTargetId ? [session] : [];
    });
    const target = this.mSessions.get(sTargetId);
    if (!target || target.deleted || aSources.length === 0) return null;
    const { db } = this.deps;
    const sActiveSourceId = aSources.find((s) => s.id === this.sActiveId)?.id ?? null;
    const aMoved: { sId: string; aSolveIds: string[] }[] = [];
    const bOk = await this.write("Merging the sessions", async () => {
      await this.requireAllSaved();
      const nNow = this.now();
      const aDeleted = aSources.map((s): Session => ({ ...s, deleted: true, updatedAt: nNow }));
      await db.transaction("rw", db.sessions, db.solves, db.outbox, async () => {
        for (const { id } of aSources) aMoved.push({ sId: id, aSolveIds: await this.reassignSolves((await this.readRows(id)) as Solve[], sTargetId, nNow) });
        await this.storeSessions(aDeleted);
      });
      await this.afterReassign(aDeleted, sActiveSourceId === null ? null : sTargetId);
    });
    return bOk ? { sTargetId, aSources: aMoved, sActiveSourceId } : null;
  }

  /** Takes a merge back: the sessions return with the solves that are still in the target. */
  async undoMerge(merge: SessionMerge): Promise<boolean> {
    const { db } = this.deps;
    return this.write("Undoing the merge", async () => {
      await this.requireAllSaved();
      const nNow = this.now();
      const aRestored = merge.aSources.flatMap(({ sId }) => {
        const session = this.mSessions.get(sId);
        return session ? [{ ...session, deleted: false, updatedAt: nNow }] : [];
      });
      await db.transaction("rw", db.sessions, db.solves, db.outbox, async () => {
        for (const { id } of aRestored) {
          const aIds = merge.aSources.find((s) => s.sId === id)?.aSolveIds ?? [];
          const aRows = await db.solves.bulkGet([...aIds]);
          await this.reassignSolves(aRows.flatMap((row) => (row?.sessionId === merge.sTargetId ? [row] : [])), id, nNow);
        }
        await this.storeSessions(aRestored);
      });
      const bReopen = merge.sActiveSourceId !== null && this.sActiveId === merge.sTargetId;
      await this.afterReassign(aRestored, bReopen ? merge.sActiveSourceId : null);
    });
  }

  /** A solve still waiting for its write would be stored with its old session afterwards. */
  private async requireAllSaved(): Promise<void> {
    if (this.mPending.size > 0) await this.flushPending();
    if (this.mPending.size > 0 || this.mInFlight.size > 0) throw new Error("some solves are not saved yet");
  }

  /** Gives stored solves another session and marks them for upload (inside the caller's transaction); returns their ids. */
  private async reassignSolves(aRows: readonly Solve[], sSessionId: string, nNow: number): Promise<string[]> {
    const { db } = this.deps;
    // Always newer than the stored version, also one from a device whose clock is ahead.
    const aNext = aRows.map((row) => ({ ...row, sessionId: sSessionId, updatedAt: Math.max(nNow, (Number(row.updatedAt) || 0) + 1) }));
    await db.solves.bulkPut(aNext);
    await db.outbox.bulkPut(outboxEntries("solve", aNext));
    return aNext.map((row) => row.id);
  }

  /** Cache after reassignSolves; sOpenId: the session to open instead of the current one. */
  private async afterReassign(aSessions: readonly Session[], sOpenId: string | null): Promise<void> {
    for (const session of aSessions) this.mSessions.set(session.id, session);
    this.dropCounts();
    if (sOpenId !== null) {
      this.sActiveId = sOpenId;
      this.deps.writeActiveSessionId(sOpenId);
    }
    await this.loadActiveSolves();
  }

  /** Swaps the sort position with the neighbour above (-1) or below (+1). */
  async moveSession(sId: string, nDirection: -1 | 1): Promise<boolean> {
    const aVisible = this.visibleSessions();
    const nIndex = aVisible.findIndex((s) => s.id === sId);
    const current = aVisible[nIndex];
    const other = aVisible[nIndex + nDirection];
    if (!current || !other) return false;
    const nNow = this.now();
    return this.putSessions(
      [
        { ...current, sortOrder: other.sortOrder, updatedAt: nNow },
        { ...other, sortOrder: current.sortOrder, updatedAt: nNow },
      ],
      "Reordering sessions",
    );
  }

  // ---------------------------------------------------------------- error log

  /** Appends to the local error log (last 100 entries). Never throws. */
  /** sPlace: kind of error and place in the code, for the admin page (errorPlace). */
  logError(sSource: string, sMessage: string, sPlace?: string): void {
    const entry: ErrorLogEntry = { createdAt: this.deps.now(), source: sSource, message: sMessage.slice(0, 1000) };
    console.error(`[${sSource}] ${sMessage}`);
    countError(sSource, sMessage, sPlace);
    this.memoryLog = [...this.memoryLog, entry].slice(-N_ERROR_LOG_MAX);
    const { db } = this.deps;
    if (!db.isOpen()) return;
    db.transaction("rw", db.errorLog, async () => {
      await db.errorLog.add(entry);
      const nCount = await db.errorLog.count();
      if (nCount > N_ERROR_LOG_MAX) {
        const aOld = await db.errorLog.orderBy("nId").limit(nCount - N_ERROR_LOG_MAX).primaryKeys();
        await db.errorLog.bulkDelete(aOld);
      }
    }).catch((error: unknown) => {
      // The log itself failed; the entry is still in memory for this session.
      console.error("Could not write the error log:", error);
    });
  }

  async getErrorLog(): Promise<ErrorLogEntry[]> {
    try {
      const aStored = await this.deps.db.errorLog.orderBy("nId").reverse().toArray();
      return aStored.length > 0 ? aStored : [...this.memoryLog].reverse();
    } catch (error: unknown) {
      console.error("Could not read the error log:", error);
      return [...this.memoryLog].reverse();
    }
  }

  async clearErrorLog(): Promise<boolean> {
    this.memoryLog = [];
    return this.write("Clearing the error log", async () => {
      await this.deps.db.errorLog.clear();
    });
  }

  // ---------------------------------------------------------------- internals

  private now(): number {
    // Strictly increasing so updatedAt always orders edits within this tab.
    const nNow = Math.max(this.deps.now(), this.nLastNow + 1);
    this.nLastNow = nNow;
    return nNow;
  }

  /** Active session's solves including in-flight and pending ones, newest first (for round assignment). */
  private solvesIncludingUnsaved(sSessionId: string): Solve[] {
    const aExtra = [...this.mPending.values(), ...this.mInFlight.values()]
      .filter((s) => s.sessionId === sSessionId && !s.deleted)
      .sort(byCreatedDesc);
    if (aExtra.length === 0) return [...this.snapshot.solves];
    const sExtraIds = new Set(aExtra.map((s) => s.id));
    return [...aExtra, ...this.snapshot.solves.filter((s) => !sExtraIds.has(s.id))];
  }

  private activeSession(): Session | null {
    return (this.sActiveId && this.mSessions.get(this.sActiveId)) || null;
  }

  private visibleSessions(): Session[] {
    return [...this.mSessions.values()].filter((s) => !s.deleted).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  private pickActiveSessionId(sPreferred: string | null): string | null {
    const preferred = sPreferred ? this.mSessions.get(sPreferred) : undefined;
    if (preferred && !preferred.deleted) return preferred.id;
    return this.visibleSessions()[0]?.id ?? null;
  }

  private buildSession(input: NewSessionInput, settings: SessionSettings = defaultSessionSettings): Session {
    const nNow = this.now();
    const nMaxOrder = Math.max(0, ...[...this.mSessions.values()].map((s) => s.sortOrder));
    return {
      id: this.deps.createId(),
      name: input.name.trim(),
      event: input.event,
      type: input.type,
      ...(input.type === "multiphase" ? { nPhases: input.nPhases ?? 2 } : {}),
      ...(input.scrambleType ? { scrambleType: input.scrambleType } : {}),
      settings,
      sortOrder: this.mSessions.size === 0 ? 1 : nMaxOrder + 1,
      createdAt: nNow,
      updatedAt: nNow,
      deleted: false,
    };
  }

  private async createDefaultSession(): Promise<void> {
    const legacy = this.deps.readLegacySettings();
    const parsedSettings = sessionSettingsSchema.safeParse({ ...defaultSessionSettings, ...legacy.settings });
    const sEvent = legacy.event && A_EVENT_IDS.includes(legacy.event) ? legacy.event : "333";
    const session = this.buildSession(
      { name: "Session 1", event: sEvent, type: "standard" },
      parsedSettings.success ? parsedSettings.data : defaultSessionSettings,
    );
    await this.storeSessions([session]);
    this.mSessions.set(session.id, session);
    // Remembered so the first sync of an account can drop it again if it stays unused (no duplicates).
    await this.deps.db.meta.put({ key: S_DEFAULT_SESSION_KEY, value: session.id });
  }

  private async loadSessions(): Promise<void> {
    const aRows: unknown[] = await this.deps.db.sessions.toArray();
    this.mSessions.clear();
    this.quarantine = this.quarantine.filter((q) => q.sTable !== "sessions");
    for (const row of aRows) {
      const parsed = sessionSchema.safeParse(row);
      if (parsed.success) this.mSessions.set(parsed.data.id, parsed.data);
      else this.addQuarantine("sessions", row, issuesOf(parsed.error));
    }
  }

  /**
   * Reads the active session's solves (with nNewest: only the newest ones, if there are more). What this
   * store commits while the read is under way is kept: the read may have started before it.
   */
  private async loadActiveSolves(nNewest?: number): Promise<void> {
    const mWritten = new Map<string, Solve>();
    this.loadWrites.add(mWritten);
    const nLoad = ++this.nLoads;
    try {
      await this.readActiveSolves(mWritten, nLoad, nNewest);
    } finally {
      this.loadWrites.delete(mWritten);
    }
  }

  private async readActiveSolves(mWritten: ReadonlyMap<string, Solve>, nLoad: number, nNewest?: number): Promise<void> {
    const sId = this.sActiveId;
    if (!sId) {
      this.mSolves.clear();
      this.bSolvesComplete = true;
      return;
    }
    const aRows: unknown[] =
      nNewest === undefined
        ? await this.readRows(sId)
        : await this.deps.db.solves.where("[sessionId+createdAt]").between([sId, Dexie.minKey], [sId, Dexie.maxKey]).reverse().limit(nNewest + 1).toArray();
    const bComplete = nNewest === undefined || aRows.length <= nNewest;
    const aInvalid: { row: unknown; sIssue: string }[] = [];
    const aSolves = await parseSolves(bComplete ? aRows : aRows.slice(0, nNewest), (row, sIssue) => aInvalid.push({ row, sIssue }));
    // Another session was opened meanwhile, or a later read is already shown: that one is in charge.
    if (sId !== this.sActiveId || nLoad < this.nLoadApplied) return;
    this.nLoadApplied = nLoad;
    this.mSolves.clear();
    this.quarantine = this.quarantine.filter((q) => q.sTable !== "solves");
    for (const solve of aSolves) this.mSolves.set(solve.id, solve);
    for (const { row, sIssue } of aInvalid) this.addQuarantine("solves", row, sIssue);
    for (const solve of mWritten.values()) {
      const stored = this.mSolves.get(solve.id);
      if (stored && stored.updatedAt >= solve.updatedAt) continue;
      if (solve.sessionId === sId) this.mSolves.set(solve.id, solve);
      else this.mSolves.delete(solve.id);
    }
    this.bSolvesComplete = bComplete;
  }

  private addQuarantine(sTable: string, row: unknown, sIssue: string): void {
    const rawId = typeof row === "object" && row !== null && "id" in row ? (row as { id: unknown }).id : null;
    const sId = typeof rawId === "string" ? rawId : null;
    this.quarantine.push({ sTable, sId, sIssue });
    const sKey = `${sTable}:${sId ?? sIssue}`;
    if (this.loggedQuarantine.has(sKey)) return;
    this.loggedQuarantine.add(sKey);
    this.logError("data", `Invalid ${sTable} record ${sId ?? "(no id)"} skipped: ${sIssue}`);
  }

  private async replayWal(): Promise<void> {
    const { solves, nInvalid } = this.deps.wal.read();
    if (nInvalid > 0) this.logError("data", `${nInvalid} unreadable entries in the write-ahead log were skipped.`);
    if (solves.length === 0) return;
    const { db } = this.deps;
    const aApplied: Solve[] = [];
    await db.transaction("rw", db.solves, db.outbox, async () => {
      for (const logged of solves) {
        const existing = solveSchema.safeParse(await db.solves.get(logged.id));
        if (!existing.success || existing.data.updatedAt < logged.updatedAt) {
          await db.solves.put(logged);
          aApplied.push(logged);
        }
      }
      await db.outbox.bulkPut(outboxEntries("solve", aApplied));
    });
    this.deps.wal.remove(solves);
    if (aApplied.length > 0) this.logError("storage", `Recovered ${aApplied.length} unsaved change(s) from the last visit.`);
  }

  private async patchSolves(aIds: readonly string[], patch: (solve: Solve) => Partial<Solve>, known?: Solve): Promise<boolean> {
    const nNow = this.now();
    const aRecords: Solve[] = [];
    for (const sId of aIds) {
      const existing = this.newestVersion(sId) ?? (known?.id === sId ? known : undefined);
      if (!existing) continue;
      const next: Solve = { ...existing, ...patch(existing), updatedAt: nNow };
      if (next.comment === undefined) delete next.comment;
      if (next.roundId === undefined) delete next.roundId;
      aRecords.push(next);
    }
    if (aRecords.length === 0) return false;
    return this.commitSolves(aRecords);
  }

  /** The latest known state of a solve: an edit still being written (or waiting for a retry) counts. */
  private newestVersion(sId: string): Solve | undefined {
    let newest: Solve | undefined;
    for (const solve of [this.mSolves.get(sId), this.mPending.get(sId), this.mInFlight.get(sId)]) {
      if (solve && (!newest || solve.updatedAt > newest.updatedAt)) newest = solve;
    }
    return newest;
  }

  /** WAL first, then one transaction; the cache changes only after the commit. */
  private async commitSolves(aRecords: readonly Solve[]): Promise<boolean> {
    for (const record of aRecords) {
      const parsed = solveSchema.safeParse(record);
      if (!parsed.success) {
        // A programming error, not a storage problem: retrying would never succeed.
        this.reportWriteError("Saving a solve", new Error(`invalid record: ${issuesOf(parsed.error)}`));
        return false;
      }
    }
    this.deps.wal.put(aRecords);
    for (const record of aRecords) this.mInFlight.set(record.id, record);
    const { db } = this.deps;
    try {
      await db.transaction("rw", db.solves, db.outbox, async () => {
        await db.solves.bulkPut([...aRecords]);
        await db.outbox.bulkPut(outboxEntries("solve", aRecords));
      });
    } catch (error: unknown) {
      this.clearInFlight(aRecords);
      // A newer version written meanwhile includes this change: retrying this one would undo it.
      for (const record of aRecords) if ((this.newestVersion(record.id)?.updatedAt ?? 0) <= record.updatedAt) this.mPending.set(record.id, record);
      this.reportWriteError(`Saving ${aRecords.length === 1 ? "a solve" : `${aRecords.length} solves`}`, error);
      this.scheduleRetry();
      return false;
    }
    this.clearInFlight(aRecords);
    this.deps.wal.remove(aRecords);
    for (const record of aRecords) {
      if ((this.mPending.get(record.id)?.updatedAt ?? Infinity) <= record.updatedAt) this.mPending.delete(record.id);
    }
    // Also the open session: moved solves leave it, and its count is asked for once another one is open.
    this.dropCounts([...aRecords.map((r) => r.sessionId), this.sActiveId]);
    this.applyToCache(aRecords);
    this.deps.channel?.postMessage({ type: "changed" });
    this.emit();
    return true;
  }

  private clearInFlight(aRecords: readonly Solve[]): void {
    for (const record of aRecords) {
      if (this.mInFlight.get(record.id) === record) this.mInFlight.delete(record.id);
    }
  }

  private applyToCache(aRecords: readonly Solve[]): void {
    for (const mWritten of this.loadWrites) for (const record of aRecords) mWritten.set(record.id, record);
    for (const record of aRecords) {
      if (record.sessionId === this.sActiveId) this.mSolves.set(record.id, record);
      else this.mSolves.delete(record.id);
    }
  }

  private scheduleRetry(): void {
    if (this.bRetryScheduled) return;
    const nDelay = A_PENDING_RETRY_MS[Math.min(this.nRetry, A_PENDING_RETRY_MS.length - 1)] ?? 30000;
    this.nRetry++;
    this.bRetryScheduled = true;
    this.deps.schedule(() => {
      this.bRetryScheduled = false;
      void this.flushPending();
    }, nDelay);
  }

  private async flushPending(): Promise<void> {
    const aRecords = [...this.mPending.values()];
    if (aRecords.length === 0) return;
    const bOk = await this.commitSolves(aRecords);
    if (bOk) {
      this.nRetry = 0;
      if (this.mPending.size === 0) this.sWriteError = null;
      this.emit();
    }
  }

  private async putSessions(aSessions: readonly Session[], sWhat: string): Promise<boolean> {
    return this.write(sWhat, async () => {
      await this.storeSessions(aSessions);
      for (const session of aSessions) this.mSessions.set(session.id, session);
    });
  }

  /** Writes sessions and marks them for upload, in one transaction. */
  private async storeSessions(aSessions: readonly Session[]): Promise<void> {
    const { db } = this.deps;
    await db.transaction("rw", db.sessions, db.outbox, async () => {
      await db.sessions.bulkPut([...aSessions]);
      await db.outbox.bulkPut(outboxEntries("session", aSessions));
    });
  }

  /** Runs a non-solve write; on failure the change is not applied and the error is shown. */
  private async write(sWhat: string, fn: () => Promise<void>): Promise<boolean> {
    try {
      await fn();
    } catch (error: unknown) {
      this.reportWriteError(sWhat, error);
      return false;
    }
    this.deps.channel?.postMessage({ type: "changed" });
    this.emit();
    return true;
  }

  private reportWriteError(sWhat: string, error: unknown): void {
    countSignal("save_failed");
    this.sWriteError = `${sWhat} failed: ${messageOf(error)}`;
    this.logError("storage", this.sWriteError);
    this.emit();
  }

  private onRemoteChange(): void {
    if (this.bPaused) {
      this.bReloadWanted = true;
      return;
    }
    void this.reloadFromDb();
  }

  private async reloadFromDb(): Promise<void> {
    try {
      this.dropCounts();
      await this.loadSessions();
      this.sActiveId = this.pickActiveSessionId(this.sActiveId);
      await this.loadActiveSolves();
      this.emit();
    } catch (error: unknown) {
      this.reportWriteError("Reloading data", error);
    }
  }

  private emit(status?: DataStatus): void {
    const aAll = [...this.mSolves.values()].sort(byCreatedDesc);
    const aSessions = [...this.mSessions.values()].sort((a, b) => a.sortOrder - b.sortOrder);
    this.snapshot = {
      status: status ?? this.snapshot.status,
      sFatalError: null,
      sessions: aSessions.filter((s) => !s.deleted),
      deletedSessions: aSessions.filter((s) => s.deleted),
      activeSession: this.activeSession(),
      solves: aAll.filter((s) => !s.deleted),
      deletedSolves: aAll.filter((s) => s.deleted),
      pending: [...this.mPending.values()],
      quarantine: [...this.quarantine],
      sWriteError: this.sWriteError,
      bPersisted: this.bPersisted,
      bSolvesComplete: this.bSolvesComplete,
    };
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

function isRecordDeleted(row: unknown): boolean {
  return typeof row === "object" && row !== null && "deleted" in row && (row as { deleted: unknown }).deleted === true;
}
