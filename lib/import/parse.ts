import * as z from "zod/mini";
import { N_COMMENT_MAX, N_MAX_PHASES, N_MIN_PHASES, sessionSchema, solveSchema, type Session, type Solve } from "@/lib/db/schema";
import { N_BACKUP_VERSION, S_BACKUP_FORMAT } from "@/lib/export/formats";
import { learnStateSchema, type LearnState } from "@/lib/algs/learn";
import { splitOhAlgs } from "@/lib/algs/setNames";
import { algEditsSchema } from "@/lib/settings/schema";
import { forEachSliced } from "@/lib/platform/slices";
import type { EventId } from "@/lib/scramble/events";
import type { Penalty } from "@/lib/timer/time";

/** Imported files are size-limited (spec); csTimer exports with ~100k solves are around 10 MB. */
export const N_IMPORT_MAX_BYTES = 50 * 1024 * 1024;
const N_IMPORT_MAX_SESSIONS = 1000;
const N_IMPORT_MAX_SOLVES = 1_000_000;

const N_MAX_TIME_MS = 24 * 60 * 60 * 1000;
const N_SCRAMBLE_MAX = 12000;

/** A solve from a csTimer file (no ids; the session decides the event). */
interface ForeignSolve {
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  comment: string;
  createdAt: number;
  /** Cumulative split points (multiphase), the last equals timeMs. */
  phasesMs?: number[];
}

export type ParsedImport =
  | { format: "backup"; sessions: Session[]; solves: Solve[]; nInvalid: number; algEdits: Record<string, string>; algLearn: LearnState }
  | { format: "cstimer"; sessions: { sName: string; event: EventId; bKnownEvent: boolean; solves: ForeignSolve[] }[]; nInvalid: number };

export class ImportError extends Error {}

// ---------- Timeroni backup ----------

const backupSchema = z.object({
  format: z.literal(S_BACKUP_FORMAT),
  version: z.literal(N_BACKUP_VERSION),
  sessions: z.array(z.unknown()).check(z.maxLength(N_IMPORT_MAX_SESSIONS)),
  solves: z.array(z.unknown()).check(z.maxLength(N_IMPORT_MAX_SOLVES)),
  algEdits: z.optional(z.unknown()),
  /** Missing in backups from before One Handed had its own algorithms. */
  bOhAlgsSplit: z.optional(z.unknown()),
  algLearn: z.optional(z.unknown()),
});

/** Every record is validated on its own: invalid ones (and solves of unknown sessions) are skipped and counted. */
async function parseBackup(raw: unknown): Promise<ParsedImport> {
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) throw new ImportError("This is not a valid Timeroni backup.");
  let nInvalid = 0;
  const sessions: Session[] = [];
  for (const row of parsed.data.sessions) {
    const session = sessionSchema.safeParse(row);
    if (session.success) sessions.push(session.data);
    else nInvalid++;
  }
  const sessionIds = new Set(sessions.map((s) => s.id));
  const solves: Solve[] = [];
  await forEachSliced(parsed.data.solves, (row) => {
    const solve = solveSchema.safeParse(row);
    if (solve.success && sessionIds.has(solve.data.sessionId)) solves.push(solve.data);
    else nInvalid++;
  });
  const algEdits = algEditsSchema.parse(parsed.data.algEdits ?? {});
  return { format: "backup", sessions, solves, nInvalid, algEdits: parsed.data.bOhAlgsSplit === true ? algEdits : splitOhAlgs(algEdits), algLearn: learnStateSchema.parse(parsed.data.algLearn ?? {}) };
}

// ---------- csTimer ----------

/** csTimer scramble types -> events (WCA types and their common variants); anything else becomes 3x3. */
const M_CSTIMER_EVENT: Record<string, EventId> = {
  "333": "333",
  "333o": "333",
  "222so": "222",
  "222o": "222",
  "444wca": "444",
  "444o": "444",
  "444m": "444",
  "555wca": "555",
  "555o": "555",
  "666wca": "666",
  "666o": "666",
  "777wca": "777",
  "777o": "777",
  "333ni": "333bf",
  "333bld": "333bf",
  "444bld": "444bf",
  "555bld": "555bf",
  "333fm": "333fm",
  "333oh": "333oh",
  clkwca: "clock",
  clko: "clock",
  mgmp: "minx",
  minx2g: "minx",
  pyrso: "pyram",
  pyro: "pyram",
  skbso: "skewb",
  skbo: "skewb",
  sqrs: "sq1",
  ftoso: "fto",
  fto: "fto",
  sq1h: "sq1",
  r234: "relay",
  r2345: "relay",
  r23456: "relay",
  r234567: "relay",
};

const csTimerSolveSchema = z.tuple([z.array(z.number()).check(z.minLength(2)), z.string(), z.string(), z.number()], z.unknown());

const sessionDataSchema = z.record(
  z.string(),
  z.looseObject({
      name: z.optional(z.union([z.string(), z.number()])),
      scrType: z.optional(z.string()),
      opt: z.optional(z.looseObject({ scrType: z.optional(z.string()) })),
    }),
);

function csTimerSolve(row: unknown): ForeignSolve | null {
  const parsed = csTimerSolveSchema.safeParse(row);
  if (!parsed.success) return null;
  const [aTime, sScramble, sComment, nSeconds] = parsed.data;
  const nPenalty = aTime[0] as number;
  const nTime = aTime[1] as number;
  if (!Number.isInteger(nTime) || nTime < 0 || nTime > N_MAX_TIME_MS || !Number.isFinite(nSeconds) || nSeconds < 0) return null;
  const penalty: Penalty | null = nPenalty === -1 ? "dnf" : nPenalty === 2000 ? "plus2" : nPenalty === 0 ? "none" : null;
  if (penalty === null) return null;
  // Multiphase: csTimer appends the split points after the time (cumulative, newest first). Sorted, so
  // the order does not matter; ignored unless they are whole ms within the time and give 2-10 phases.
  const aSplits = aTime.slice(2).sort((a, b) => a - b);
  const bPhases = aSplits.length >= N_MIN_PHASES - 1 && aSplits.length <= N_MAX_PHASES - 1 && aSplits.every((n) => Number.isInteger(n) && n >= 0 && n <= nTime);
  return {
    ...(bPhases ? { phasesMs: [...aSplits, nTime] } : {}),
    timeMs: nTime,
    penalty,
    scramble: sScramble.slice(0, N_SCRAMBLE_MAX),
    comment: sComment.slice(0, N_COMMENT_MAX),
    createdAt: Math.round(nSeconds * 1000),
  };
}

async function parseCsTimer(raw: Record<string, unknown>): Promise<ParsedImport> {
  let mData: z.infer<typeof sessionDataSchema> = {};
  const properties = raw.properties;
  if (typeof properties === "object" && properties !== null && "sessionData" in properties) {
    const sessionData = (properties as { sessionData: unknown }).sessionData;
    try {
      const parsed = sessionDataSchema.safeParse(typeof sessionData === "string" ? JSON.parse(sessionData) : sessionData);
      if (parsed.success) mData = parsed.data;
    } catch (error: unknown) {
      // Unreadable session names / types: the sessions are still imported, as "Session n" in 3x3.
      console.warn("csTimer sessionData could not be read:", error);
    }
  }
  const aKeys = Object.keys(raw)
    .filter((sKey) => /^session\d+$/.test(sKey))
    .sort((a, b) => Number(a.slice(7)) - Number(b.slice(7)));
  if (aKeys.length === 0) throw new ImportError("This file contains no csTimer sessions.");
  if (aKeys.length > N_IMPORT_MAX_SESSIONS) throw new ImportError(`Too many sessions (more than ${N_IMPORT_MAX_SESSIONS}).`);
  let nInvalid = 0;
  let nTotal = 0;
  const sessions: Extract<ParsedImport, { format: "cstimer" }>["sessions"] = [];
  for (const sKey of aKeys) {
    const sIndex = sKey.slice(7);
    const meta = mData[sIndex];
    const sType = meta?.scrType ?? meta?.opt?.scrType ?? "333";
    const event = M_CSTIMER_EVENT[sType];
    const sName = String(meta?.name ?? `Session ${sIndex}`).trim().slice(0, 50) || `Session ${sIndex}`;
    const aRows = raw[sKey];
    const solves: ForeignSolve[] = [];
    if (Array.isArray(aRows)) {
      nTotal += aRows.length;
      if (nTotal > N_IMPORT_MAX_SOLVES) throw new ImportError(`Too many solves (more than ${N_IMPORT_MAX_SOLVES}).`);
      await forEachSliced(aRows, (row) => {
        const solve = csTimerSolve(row);
        if (solve) solves.push(solve);
        else nInvalid++;
      });
    } else nInvalid++;
    sessions.push({ sName, event: event ?? "333", bKnownEvent: event !== undefined, solves });
  }
  return { format: "cstimer", sessions, nInvalid };
}

/** Reads a Timeroni backup or a csTimer export (JSON), in slices (large files); fails with an ImportError with a readable message. */
export async function parseImport(sText: string): Promise<ParsedImport> {
  if (sText.length > N_IMPORT_MAX_BYTES) throw new ImportError("The file is too large (50 MB at most).");
  let raw: unknown;
  try {
    raw = JSON.parse(sText);
  } catch {
    throw new ImportError("The file is not valid JSON.");
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new ImportError("Unknown file format.");
  if ((raw as { format?: unknown }).format === S_BACKUP_FORMAT) return parseBackup(raw);
  return parseCsTimer(raw as Record<string, unknown>);
}
