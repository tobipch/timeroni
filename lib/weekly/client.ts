import * as z from "zod/mini";
import { timeoutSignal } from "@/lib/platform/timeoutSignal";
import { weeklyErrorSchema, weeklyResponseSchema, type WeeklyError, type WeeklyEventState, type WeeklyMedals, type WeeklyOverview, type WeeklyRequest } from "./protocol";
import { A_WEEKLY_EVENTS, timeLeftText, weeklyFormat, weekOf, type WeeklyEventId } from "./rules";

/** The Weekly Competition in the browser: the API call and what the device keeps of an open attempt. */

export type WeeklyProblem = WeeklyError | "offline";
export type WeeklyResult<T> = { bOk: true; state: T } | { bOk: false; code: WeeklyProblem };

type Answer<R extends WeeklyRequest> = R extends { action: "list" } ? WeeklyOverview : R extends { action: "medals" } ? WeeklyMedals : WeeklyEventState;

/** Longer than the server may take (60 s): the first person of the week waits for the scrambles. */
const N_TIMEOUT_MS = 65_000;

export async function callWeekly<R extends WeeklyRequest>(request: R): Promise<WeeklyResult<Answer<R>>> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch("/api/weekly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), cache: "no-store", signal: timeoutSignal(N_TIMEOUT_MS) });
    body = await response.json();
  } catch {
    // No connection, no answer in time, or a page instead of JSON (a hotel Wi-Fi): the caller offers to try again.
    return { bOk: false, code: "offline" };
  }
  if (!response.ok) {
    const parsed = weeklyErrorSchema.safeParse(body);
    return { bOk: false, code: parsed.success ? parsed.data.error : "failed" };
  }
  const parsed = weeklyResponseSchema.safeParse(body);
  const sKind = request.action === "list" || request.action === "medals" ? request.action : "event";
  if (!parsed.success || parsed.data.kind !== sKind) return { bOk: false, code: "failed" };
  return { bOk: true, state: parsed.data as Answer<R> };
}

export function problemText(code: WeeklyProblem): string {
  switch (code) {
    case "offline":
      return "No connection. Check your internet and try again.";
    case "unavailable":
      return "The Weekly Competition is not available right now.";
    case "signin":
      return "You are signed out. Sign in again in Settings.";
    case "rate":
      return "Too many requests. Wait a moment.";
    case "over":
      return "This week is over.";
    case "changed":
      return "This event was continued on another device.";
    case "record":
      return "That is faster than the world record. Check the time, or choose DNF.";
    case "impossible":
      return "That does not fit: the scramble was not shown for that long, or it is over the limit.";
    case "solution":
      return "This solution does not solve the scramble.";
    case "failed":
      return "Something went wrong. Try again.";
  }
}

const S_KEY = "timeroni.weekly.v1";

const openSchema = z.object({
  nWeek: z.number(),
  n: z.number(),
  /** The timer was started and has no result yet. */
  bRunning: z.catch(z.boolean(), false),
  /** A result that has not reached the server yet. */
  pending: z.catch(z.nullable(z.object({ nTimeMs: z.number(), penalty: z.enum(["none", "plus2", "dnf"]) })), null),
  /** Solved in the normal timer: where the solve is. It is not added to a session again. */
  saved: z.catch(z.nullable(z.object({ sId: z.string(), sSessionId: z.string() })), null),
  /** MultiBLD: when the clock was started. */
  nClockStart: z.catch(z.nullable(z.number()), null),
  /** FMC: what is typed so far. */
  sSolution: z.catch(z.string(), ""),
});
/** What this device knows about an attempt whose scramble was shown. */
export type OpenAttempt = z.infer<typeof openSchema>;

const stashSchema = z.object({
  open: z.catch(z.partialRecord(z.enum(A_WEEKLY_EVENTS), openSchema), {}),
  /** For the tile in the Tools list. */
  seen: z.catch(z.nullable(z.object({ nWeek: z.number(), nDone: z.number() })), null),
});
type Stash = z.infer<typeof stashSchema>;

function loadStash(): Stash {
  try {
    const parsed = stashSchema.safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "null"));
    if (parsed.success) return parsed.data;
  } catch (error) {
    // Broken JSON or storage blocked: open attempts are not known here (the server still has them).
    console.warn("Weekly Competition: storage not readable", error);
  }
  return { open: {}, seen: null };
}

function saveStash(stash: Stash): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(stash));
  } catch (error) {
    // Storage blocked: an attempt lasts as long as the page is open.
    console.warn("Weekly Competition: storage not writable", error);
  }
}

export function loadOpenAttempt(nWeek: number, event: WeeklyEventId, n: number): OpenAttempt {
  const open = loadStash().open[event];
  return open?.nWeek === nWeek && open.n === n ? open : newOpenAttempt(nWeek, n);
}

export function saveOpenAttempt(event: WeeklyEventId, open: OpenAttempt | null): void {
  const stash = loadStash();
  const next = { ...stash.open };
  if (open) next[event] = open;
  else delete next[event];
  saveStash({ ...stash, open: next });
}

const newOpenAttempt = (nWeek: number, n: number): OpenAttempt => ({ nWeek, n, bRunning: false, pending: null, saved: null, nClockStart: null, sSolution: "" });

export const eventsDone = (overview: WeeklyOverview): number => overview.events.filter((e) => e.nDone >= weeklyFormat(e.event).nAttempts).length;

/** Remembers how many events of the running week are done. */
export function rememberOverview(overview: WeeklyOverview): void {
  if (overview.nWeek === weekOf(overview.nNow)) saveStash({ ...loadStash(), seen: { nWeek: overview.nWeek, nDone: eventsDone(overview) } });
}

/** The second line of the tile in the Tools list. */
export function weeklyTileText(bSignedOut: boolean, nNow: number): string {
  const nWeek = weekOf(nNow);
  const sLeft = timeLeftText(nWeek, nNow);
  if (bSignedOut) return `${sLeft}, sign in to take part`;
  const { seen } = loadStash();
  return seen?.nWeek === nWeek ? `${sLeft}, ${seen.nDone} of ${A_WEEKLY_EVENTS.length} done` : `${sLeft}, ${A_WEEKLY_EVENTS.length} events`;
}
