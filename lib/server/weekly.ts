import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Solve } from "@/lib/db/schema";
import { singleValue } from "@/lib/records/records";
import { countFmcMoves, N_FMC_MAX_MOVES, solvesScramble } from "@/lib/scramble/fmc";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import type { WcaLookup, WcaPair } from "@/lib/server/wca";
import { weeklyScrambles } from "@/lib/server/weeklyScrambles";
import { multiTimeLimitMs } from "@/lib/stats/multi";
import { decodeSolve, isCompactSolve, unpackUuid } from "@/lib/sync/compactSolve";
import { N_MS_PER_MOVE, type Penalty } from "@/lib/timer/time";
import type { WeeklyAdminAction, WeeklyAdminList, WeeklyError, WeeklyEventState, WeeklyMedals, WeeklyOverview, WeeklyRequest, WeeklyResultRequest, WeeklyStatus } from "@/lib/weekly/protocol";
import {
  A_WEEKLY_EVENTS,
  attemptText,
  attemptTexts,
  attemptValue,
  entryValue,
  isUnrealistic,
  isWeek,
  N_FIRST_WEEK,
  N_MEDAL_PEOPLE,
  N_FMC_SEND_MS,
  N_WEEK_GRACE_MS,
  rankEntries,
  valueText,
  weekEndMs,
  weeklyFormat,
  weekOf,
  type WeeklyEventId,
  type WeeklyReference,
  type WeeklyResult,
} from "@/lib/weekly/rules";

/**
 * Weekly Competition on the server (user request 2026-12-24, docs/tools.md): hands out one scramble at a time,
 * checks the results and keeps the ranking hidden from people who have not finished the event.
 */

/** Requests per minute and account. */
export const N_WEEKLY_RATE_MAX = 90;
/** The clocks of phone and server need not agree to the second. */
const N_CLOCK_SLACK_MS = 2000;

export class WeeklyRefused extends Error {
  constructor(readonly code: WeeklyError) {
    super(code);
  }
}

export interface WeeklyUser {
  sId: string;
  sWcaId: string | null;
  bAdmin: boolean;
}

/** What tests replace: the WCA's numbers and the scramble generator. */
export interface WeeklyDeps {
  wca: WcaLookup;
  generate?: (event: WeeklyEventId) => Promise<string>;
}

type Attempt = typeof schema.wcAttempts.$inferSelect;
interface Entry {
  event: WeeklyEventId;
  sUserId: string;
  sName: string;
  sWcaId: string | null;
  /** As stored: ok, review, approved, removed. */
  sStatus: string;
  nOfficial: number | null;
  nUsual: number | null;
  aAttempts: Attempt[];
}

const toResult = (a: Attempt): WeeklyResult => ({ nTimeMs: a.ms, penalty: a.penalty as Penalty, nSolved: a.solved, nCubes: a.cubes });
const doneOf = (aAttempts: readonly Attempt[]): Attempt[] => aAttempts.filter((a) => a.doneAt !== null);
const wireStatus = (sStatus: string): WeeklyStatus => (sStatus === "review" || sStatus === "removed" ? sStatus : "ok");

/** Everyone's attempts of a week (of one event), by person and event. */
async function loadEntries(db: Db, nWeek: number, event?: WeeklyEventId): Promise<Entry[]> {
  const a = schema.wcAttempts;
  const e = schema.wcEntries;
  const u = schema.users;
  const aRows = await db
    .select({ attempt: a, sName: u.name, sWcaId: u.wcaId, sStatus: e.status, nOfficial: e.official, nUsual: e.usual })
    .from(a)
    .innerJoin(u, eq(u.id, a.userId))
    .leftJoin(e, and(eq(e.week, a.week), eq(e.event, a.event), eq(e.userId, a.userId)))
    .where(event ? and(eq(a.week, nWeek), eq(a.event, event)) : eq(a.week, nWeek))
    .orderBy(asc(a.event), asc(a.userId), asc(a.n));
  const mEntries = new Map<string, Entry>();
  for (const { attempt, sStatus, ...rest } of aRows) {
    const sKey = `${attempt.event}:${attempt.userId}`;
    const entry = mEntries.get(sKey) ?? { ...rest, event: attempt.event as WeeklyEventId, sUserId: attempt.userId, sStatus: sStatus ?? "ok", aAttempts: [] };
    entry.aAttempts.push(attempt);
    mEntries.set(sKey, entry);
  }
  return [...mEntries.values()];
}

/** The ranking of one event: finished entries (all with a result once the week is over), without held back ones. */
function rankingOf(event: WeeklyEventId, aEntries: readonly Entry[], bOver: boolean) {
  const { nAttempts } = weeklyFormat(event);
  return rankEntries(
    aEntries
      .filter((entry) => entry.event === event && wireStatus(entry.sStatus) === "ok")
      .map((entry) => ({ entry, aDone: doneOf(entry.aAttempts) }))
      .filter(({ aDone }) => aDone.length > 0 && (bOver || aDone.length >= nAttempts))
      .map(({ entry, aDone }) => ({ ...entryValue(event, aDone.map(toResult)), entry, aDone })),
  );
}

async function overview(db: Db, user: WeeklyUser, nWeek: number, nNow: number): Promise<WeeklyOverview> {
  const aEntries = await loadEntries(db, nWeek);
  const bOver = nNow >= weekEndMs(nWeek);
  return {
    kind: "list",
    nWeek,
    nNow,
    events: A_WEEKLY_EVENTS.map((event) => {
      const mine = aEntries.find((entry) => entry.event === event && entry.sUserId === user.sId);
      const nDone = mine ? doneOf(mine.aAttempts).length : 0;
      const bShow = bOver || nDone >= weeklyFormat(event).nAttempts;
      const aRanking = bShow ? rankingOf(event, aEntries, bOver) : [];
      const winner = aRanking[0];
      return {
        event,
        nDone,
        nPlace: aRanking.find((row) => row.entry.sUserId === user.sId)?.nPlace ?? null,
        status: wireStatus(mine?.sStatus ?? "ok"),
        sWinner: bOver && winner && winner.nValue !== null ? winner.entry.sName : null,
      };
    }),
  };
}

async function eventState(db: Db, deps: WeeklyDeps, user: WeeklyUser, nWeek: number, event: WeeklyEventId, nNow: number): Promise<WeeklyEventState> {
  const aEntries = await loadEntries(db, nWeek, event);
  const mine = aEntries.find((entry) => entry.sUserId === user.sId);
  const aDone = doneOf(mine?.aAttempts ?? []);
  // After the grace time an open attempt cannot be finished any more: the ranking shows instead of its timer.
  const open = nNow < weekEndMs(nWeek) + N_WEEK_GRACE_MS ? mine?.aAttempts.find((a) => a.doneAt === null) : undefined;
  const bOver = nNow >= weekEndMs(nWeek);
  const bFinished = aDone.length >= weeklyFormat(event).nAttempts;
  let aScrambles: string[] = [];
  if (open) {
    const aAll = await weeklyScrambles(db, nWeek, event, open.cubes ?? open.n, deps.generate);
    aScrambles = open.cubes === null ? aAll.slice(open.n - 1, open.n) : aAll;
  }
  return {
    kind: "event",
    nWeek,
    nNow,
    event,
    aAttempts: aDone.map((a) => attemptText(event, toResult(a))),
    sValue: bFinished ? valueText(event, entryValue(event, aDone.map(toResult)).nValue) : null,
    sOfficial: mine?.nOfficial != null ? valueText(event, mine.nOfficial) : null,
    status: wireStatus(mine?.sStatus ?? "ok"),
    open: open ? { n: open.n, nStartedAt: open.startedAt, nCubes: open.cubes, aScrambles } : null,
    aRanking:
      bFinished || bOver
        ? rankingOf(event, aEntries, bOver).map(({ entry, aDone: aTheirs, nPlace, nValue }) => ({
            nPlace,
            sName: entry.sName,
            sWcaId: entry.sWcaId,
            sValue: valueText(event, nValue),
            aAttempts: attemptTexts(event, aTheirs.map(toResult)),
            bMe: entry.sUserId === user.sId,
            ...(user.bAdmin ? { sUserId: entry.sUserId } : {}),
          }))
        : null,
  };
}

const attemptRow = (user: WeeklyUser, nWeek: number, event: WeeklyEventId, n: number) => {
  const a = schema.wcAttempts;
  return and(eq(a.week, nWeek), eq(a.event, event), eq(a.userId, user.sId), eq(a.n, n));
};

async function start(db: Db, deps: WeeklyDeps, user: WeeklyUser, request: Extract<WeeklyRequest, { action: "start" }>, nNow: number): Promise<void> {
  const { week: nWeek, event, n } = request;
  const a = schema.wcAttempts;
  if (nNow >= weekEndMs(nWeek)) throw new WeeklyRefused("over");
  const nCubes = event === "333mbf" ? request.nCubes : undefined;
  if (event === "333mbf" && nCubes === undefined) throw new WeeklyRefused("failed");
  // Made before the attempt starts: a failure here costs nothing.
  await weeklyScrambles(db, nWeek, event, nCubes ?? n, deps.generate);
  await db.transaction(async (tx) => {
    // The account's row is locked: two devices of one person cannot start two attempts at once.
    await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, user.sId)).for("update");
    const aMine = await tx.select().from(a).where(and(eq(a.week, nWeek), eq(a.event, event), eq(a.userId, user.sId))).orderBy(asc(a.n));
    const open = aMine.find((attempt) => attempt.doneAt === null);
    // Already shown (the answer got lost, another device of this person): the same attempt goes on.
    if (open?.n === n) return;
    if (open || n !== aMine.length + 1 || n > weeklyFormat(event).nAttempts) throw new WeeklyRefused("changed");
    await tx.insert(a).values({ week: nWeek, event, userId: user.sId, n, startedAt: nNow, ms: 0, penalty: "none", cubes: nCubes ?? null });
    await tx
      .insert(schema.wcEntries)
      .values({ week: nWeek, event, userId: user.sId, status: "ok" })
      .onDuplicateKeyUpdate({ set: { status: sql`${schema.wcEntries.status}` } });
  });
}

/** Checks a result against the attempt; what is stored. */
async function checkedResult(db: Db, deps: WeeklyDeps, request: WeeklyResultRequest, attempt: Attempt, nNow: number): Promise<{ ms: number; penalty: Penalty; solved?: number; solution?: string }> {
  const { event, week: nWeek } = request;
  const nElapsed = nNow - attempt.startedAt;
  if (event === "333fm") {
    if (request.penalty === "dnf" || nElapsed > N_FMC_SEND_MS) return { ms: 0, penalty: "dnf" };
    const sSolution = (request.sSolution ?? "").trim();
    const { nMoves, aInvalid } = countFmcMoves(sSolution);
    const sScramble = (await weeklyScrambles(db, nWeek, event, attempt.n, deps.generate))[attempt.n - 1] ?? "";
    if (aInvalid.length > 0 || nMoves < 1 || nMoves > N_FMC_MAX_MOVES || !solvesScramble(sScramble, sSolution)) throw new WeeklyRefused("solution");
    return { ms: nMoves * N_MS_PER_MOVE, penalty: "none", solution: sSolution };
  }
  if (request.penalty === "dnf") return { ms: request.nTimeMs, penalty: "dnf", ...(event === "333mbf" ? { solved: 0 } : {}) };
  // The solve cannot have taken longer than the time since its scramble was shown.
  if (request.nTimeMs < 1 || request.nTimeMs > nElapsed + N_CLOCK_SLACK_MS) throw new WeeklyRefused("impossible");
  if (event !== "333mbf") return { ms: request.nTimeMs, penalty: request.penalty };
  const nCubes = attempt.cubes ?? 0;
  if (request.nSolved === undefined || request.nSolved > nCubes || request.nTimeMs > multiTimeLimitMs(nCubes)) throw new WeeklyRefused("impossible");
  return { ms: request.nTimeMs, penalty: "none", solved: request.nSolved };
}

async function submit(db: Db, deps: WeeklyDeps, user: WeeklyUser, request: WeeklyResultRequest, nNow: number): Promise<void> {
  const { week: nWeek, event, n } = request;
  if (nNow >= weekEndMs(nWeek) + N_WEEK_GRACE_MS) throw new WeeklyRefused("over");
  const [attempt] = await db.select().from(schema.wcAttempts).where(attemptRow(user, nWeek, event, n));
  if (!attempt) throw new WeeklyRefused("changed");
  // Sent twice (the first answer was lost, two devices): the first result stays.
  if (attempt.doneAt !== null) return;
  const result = await checkedResult(db, deps, request, attempt, nNow);
  const nValue = attemptValue(event, { nTimeMs: result.ms, penalty: result.penalty, nSolved: result.solved ?? null, nCubes: attempt.cubes });
  const nRecord = nValue === null ? null : (await deps.wca.worldRecord(event)).nSingle;
  if (nValue !== null && nRecord !== null && nValue < nRecord) throw new WeeklyRefused("record");
  await db
    .update(schema.wcAttempts)
    .set({ ...result, doneAt: nNow })
    .where(and(attemptRow(user, nWeek, event, n), isNull(schema.wcAttempts.doneAt)));
}

/** The number a ranked result is compared with: the average, for "best of" events and MultiBLD the single. */
function comparable(event: WeeklyEventId, pair: WcaPair): number | null {
  const { sName } = weeklyFormat(event);
  if (sName === "Best of 3" || sName === "One attempt") return pair.nSingle;
  return pair.nAverage ?? (pair.nSingle === null ? null : pair.nSingle * (event === "333fm" ? 100 : 1));
}

/** Fewer synced solves say nothing about what is usual. */
const N_USUAL_MIN = 5;

/** The person's usual result in Timeroni: the median of their newest 100 synced solves (MultiBLD: the best one). */
async function usualValue(db: Db, sUserId: string, event: WeeklyEventId): Promise<number | null> {
  const r = schema.syncRecords;
  const aRows = await db
    .select({ id: r.id, updatedAt: r.updatedAt, data: r.data })
    .from(r)
    .where(and(eq(r.userId, sUserId), eq(r.kind, "solve"), eq(r.deleted, false), sql`coalesce(json_value(${r.data}, '$.e'), json_value(${r.data}, '$.event'), '333') = ${event}`))
    .orderBy(desc(r.updatedAt))
    .limit(100);
  const aValues = aRows
    .map((row) => (isCompactSolve(row.data) ? decodeSolve(row.data, { id: unpackUuid(row.id), updatedAt: row.updatedAt, deleted: false }) : (row.data as Solve)))
    .map((solve) => singleValue(solve))
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);
  if (event === "333mbf") return aValues[0] ?? null;
  if (aValues.length < N_USUAL_MIN) return null;
  return (aValues[Math.floor(aValues.length / 2)] ?? 0) * (event === "333fm" ? 100 : 1);
}

/** Holds an unrealistic result back until an admin has looked at it. An admin's decision stays. */
async function review(db: Db, deps: WeeklyDeps, user: WeeklyUser, nWeek: number, event: WeeklyEventId): Promise<void> {
  const e = schema.wcEntries;
  const mine = (await loadEntries(db, nWeek, event)).find((entry) => entry.sUserId === user.sId);
  if (!mine || mine.sStatus === "approved" || mine.sStatus === "removed") return;
  const { nValue } = entryValue(event, doneOf(mine.aAttempts).map(toResult));
  if (nValue === null) return;
  const [world, person, nUsual] = await Promise.all([deps.wca.worldRecord(event), deps.wca.personalRecord(user.sWcaId, event), usualValue(db, user.sId, event)]);
  const reference: WeeklyReference = { nRecord: comparable(event, world), nOfficial: comparable(event, person), nUsual };
  await db
    .update(e)
    .set({ status: isUnrealistic(event, nValue, reference) ? "review" : "ok", official: reference.nOfficial, usual: nUsual })
    .where(and(eq(e.week, nWeek), eq(e.event, event), eq(e.userId, user.sId), inArray(e.status, ["ok", "review"])));
}

/** Weeks answered at once; a device keeps what it has and asks only for newer ones. */
const N_MEDAL_WEEKS = 60;

/** Places of this person in finished weeks (medals). Places count only in events with enough people. */
async function medalWeeks(db: Db, user: WeeklyUser, nSince: number, nNow: number): Promise<WeeklyMedals> {
  const a = schema.wcAttempts;
  const aRows = await db
    .selectDistinct({ nWeek: a.week })
    .from(a)
    .where(and(eq(a.userId, user.sId), gte(a.week, nSince), isNotNull(a.doneAt)))
    .orderBy(asc(a.week))
    .limit(N_MEDAL_WEEKS);
  const aWeeks: WeeklyMedals["aWeeks"] = [];
  for (const { nWeek } of aRows) {
    if (nNow < weekEndMs(nWeek) + N_WEEK_GRACE_MS) continue;
    const aEntries = await loadEntries(db, nWeek);
    const aPlaces = A_WEEKLY_EVENTS.flatMap((event) => {
      const aRanking = rankingOf(event, aEntries, true).filter((row) => row.nValue !== null);
      const mine = aRanking.find((row) => row.entry.sUserId === user.sId);
      return mine ? [{ nPlace: mine.nPlace, bCounts: aRanking.length >= N_MEDAL_PEOPLE }] : [];
    });
    const count = (nMax: number) => aPlaces.filter((p) => p.bCounts && p.nPlace <= nMax).length;
    if (aPlaces.length > 0) aWeeks.push({ nWeek, nTop3: count(3), nWins: count(1) });
  }
  return { kind: "medals", aWeeks };
}

export async function handleWeekly(db: Db, deps: WeeklyDeps, user: WeeklyUser, request: WeeklyRequest, nNow: number): Promise<WeeklyOverview | WeeklyEventState | WeeklyMedals> {
  if (request.action === "medals") return medalWeeks(db, user, request.since ?? N_FIRST_WEEK, nNow);
  const nWeek = request.week ?? weekOf(nNow);
  if (!isWeek(nWeek, nNow)) throw new WeeklyRefused("over");
  if (request.action === "list") return overview(db, user, nWeek, nNow);
  if (request.action === "start") await start(db, deps, user, request, nNow);
  if (request.action === "result") {
    await submit(db, deps, user, request, nNow);
    await review(db, deps, user, nWeek, request.event);
  }
  return eventState(db, deps, user, nWeek, request.event, nNow);
}

const N_ADMIN_LIST_MAX = 100;

/** Results waiting for a look and removed ones, newest week first. */
export async function weeklyAdminList(db: Db): Promise<WeeklyAdminList> {
  const e = schema.wcEntries;
  const u = schema.users;
  const a = schema.wcAttempts;
  const aRows = await db
    .select({ entry: e, sName: u.name, sWcaId: u.wcaId })
    .from(e)
    .innerJoin(u, eq(u.id, e.userId))
    .where(inArray(e.status, ["review", "removed"]))
    .orderBy(desc(e.status), desc(e.week))
    .limit(N_ADMIN_LIST_MAX);
  return {
    aItems: await Promise.all(
      aRows.map(async ({ entry, sName, sWcaId }) => {
        const event = entry.event as WeeklyEventId;
        const aDone = doneOf(await db.select().from(a).where(and(eq(a.week, entry.week), eq(a.event, event), eq(a.userId, entry.userId))).orderBy(asc(a.n)));
        return {
          nWeek: entry.week,
          event,
          sUserId: entry.userId,
          sName,
          sWcaId,
          status: wireStatus(entry.status),
          sValue: valueText(event, entryValue(event, aDone.map(toResult)).nValue),
          aAttempts: aDone.map((row) => attemptText(event, toResult(row))),
          sOfficial: entry.official === null ? null : valueText(event, entry.official),
          sUsual: entry.usual === null ? null : valueText(event, entry.usual),
        };
      }),
    ),
  };
}

export async function decideWeekly(db: Db, { nWeek, event, sUserId, action }: WeeklyAdminAction): Promise<void> {
  const e = schema.wcEntries;
  await db
    .update(e)
    .set({ status: action === "approve" ? "approved" : "removed" })
    .where(and(eq(e.week, nWeek), eq(e.event, event), eq(e.userId, sUserId)));
}
