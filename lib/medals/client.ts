import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import * as z from "zod/mini";
import { N_LEARNED_LEVEL } from "@/lib/algs/learn";
import { getDataStore } from "@/lib/data/client";
import type { Session, Solve } from "@/lib/db/schema";
import { nextTask } from "@/lib/platform/slices";
import { pastRecordsFor, useRecords } from "@/lib/records/client";
import type { RegionRecords } from "@/lib/records/records";
import { getServerSettings, getSettings, subscribeSettings, type Settings } from "@/lib/settings/settings";
import { summarizeDays, type DaySummary } from "@/lib/stats/daily";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { callWeekly } from "@/lib/weekly/client";
import { medalWeekSchema, type MedalWeek } from "@/lib/weekly/protocol";
import { shiftWeek } from "@/lib/weekly/rules";
import { medalGroups, upgradedMedals, type Medal, type MedalGroup } from "./medals";

/*
 * Medals in the browser: what they need besides the solves (weekly places, learned algorithms) and the check
 * after a solve for the pop-up on the timer.
 */

const S_KEY = "timeroni.medals.v1";
const N_WEEKLY_AGE_MS = 6 * 3_600_000;
/** Weeks asked for again: a result an admin held back may be approved later. */
const N_WEEKS_AGAIN = 4;

const stashSchema = z.object({
  /** Most cases that were ever learned at once: a forgotten case does not take the medal back. */
  nAlgs: z.catch(z.number(), 0),
  weekly: z.catch(z.nullable(z.object({ sUserId: z.string(), nAt: z.number(), aWeeks: z.array(medalWeekSchema) })), null),
});
type Stash = z.infer<typeof stashSchema>;

function readStash(): Stash {
  try {
    const parsed = stashSchema.safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "null"));
    if (parsed.success) return parsed.data;
  } catch (error) {
    // Blocked storage or broken JSON: counted again from what is there now.
    console.warn("Medals: storage not readable", error);
  }
  return { nAlgs: 0, weekly: null };
}

function writeStash(change: Partial<Stash>): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify({ ...readStash(), ...change }));
  } catch (error) {
    console.warn("Medals: storage not writable", error);
  }
}

const userId = (): string | null => {
  const account = getAccount();
  return account.status === "ready" ? (account.user?.id ?? null) : null;
};

/** The places kept on this device; while it is not known who is signed in (offline), those of the last account. */
function storedWeeks(): MedalWeek[] {
  const { weekly } = readStash();
  return weekly && (getAccount().status !== "ready" || weekly.sUserId === userId()) ? weekly.aWeeks : [];
}

const learnedCount = (settings: Settings) => Object.values(settings.algLearn).filter(([nLevel]) => nLevel >= N_LEARNED_LEVEL).length;

function buildMedals(aSolves: readonly Solve[], aSessions: readonly Session[], mDays: ReadonlyMap<string, DaySummary>, records: RegionRecords | null, aWeeks: readonly MedalWeek[]): MedalGroup[] {
  return medalGroups({ aSolves, aSessions, mDays, records, aPast: pastRecordsFor(records), bSignedIn: userId() !== null, nAlgs: Math.max(readStash().nAlgs, learnedCount(getSettings())), aWeeks });
}

async function refreshWeeks(sUserId: string): Promise<MedalWeek[] | null> {
  const { weekly } = readStash();
  const aOld = weekly?.sUserId === sUserId ? weekly.aWeeks : [];
  const nLast = aOld.at(-1)?.nWeek;
  const nSince = nLast === undefined ? undefined : shiftWeek(nLast, -N_WEEKS_AGAIN);
  const result = await callWeekly({ action: "medals", ...(nSince === undefined ? {} : { since: nSince }) });
  if (!result.bOk) return null;
  const aWeeks = [...aOld.filter((w) => nSince !== undefined && w.nWeek < nSince), ...result.state.aWeeks];
  writeStash({ weekly: { sUserId, nAt: Date.now(), aWeeks } });
  return aWeeks;
}

/** The medals of the account page; aSolves = every stored solve. */
export function useMedals(aSolves: readonly Solve[], aSessions: readonly Session[], mDays: ReadonlyMap<string, DaySummary>): MedalGroup[] {
  const records = useRecords();
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const sUserId = account.status === "ready" ? (account.user?.id ?? null) : null;
  const [aWeeks, setWeeks] = useState<{ sUserId: string; a: MedalWeek[] } | null>(null);
  const nAlgs = learnedCount(settings);

  useEffect(() => {
    if (nAlgs > readStash().nAlgs) writeStash({ nAlgs });
  }, [nAlgs]);
  useEffect(() => {
    if (!sUserId) return;
    const { weekly } = readStash();
    if (weekly?.sUserId === sUserId && Date.now() - weekly.nAt < N_WEEKLY_AGE_MS) return;
    let bCurrent = true;
    void refreshWeeks(sUserId).then((a) => {
      // Offline or not available: what is stored stays.
      if (bCurrent && a) setWeeks({ sUserId, a });
    });
    return () => {
      bCurrent = false;
    };
  }, [sUserId]);

  // nAlgs and account are read inside.
  return useMemo(() => {
    void nAlgs;
    void account;
    return buildMedals(aSolves, aSessions, mDays, records, aWeeks && aWeeks.sUserId === sUserId ? aWeeks.a : storedWeeks());
  }, [aSolves, aSessions, mDays, records, aWeeks, sUserId, nAlgs, account]);
}

/** The solves of the other sessions, read once: after every solve only the active session has changed. */
let others: { sSessionId: string; aSolves: Solve[]; nAt: number } | null = null;
const N_OTHERS_AGE_MS = 10 * 60_000;
/** The medals after the last check, as long as only solves can have changed them. */
let last: { records: RegionRecords | null; sOther: string; aGroups: MedalGroup[] } | null = null;

/** After a saved solve ("Medals on the timer"): the medals it upgraded, the highest first. */
export async function checkMedals(solve: Solve, records: RegionRecords | null, nNow: number = Date.now()): Promise<Medal[]> {
  const store = getDataStore();
  if (!store.getSnapshot().bSolvesComplete) return [];
  if (others?.sSessionId !== solve.sessionId || nNow - others.nAt > N_OTHERS_AGE_MS) {
    others = { sSessionId: solve.sessionId, nAt: nNow, aSolves: (await store.getAllSolves()).filter((s) => s.sessionId !== solve.sessionId) };
    last = null;
  }
  const { solves, sessions, activeSession } = store.getSnapshot();
  // Another session was opened meanwhile: its next solve asks again.
  if (activeSession?.id !== solve.sessionId) return [];
  const settings = getSettings();
  const aWeeks = storedWeeks();
  // Records that arrived, learned cases and weekly places upgrade medals too, but not because of this solve.
  const sOther = `${learnedCount(settings)}|${settings.nDayStartHour}|${JSON.stringify(aWeeks)}`;
  // In parts: together they would hold up the next attempt with many solves.
  const build = async (aSolves: Solve[]) => {
    const mDays = summarizeDays(aSolves, settings.nDayStartHour);
    await nextTask();
    const aGroups = buildMedals(aSolves, sessions, mDays, records, aWeeks);
    await nextTask();
    return aGroups;
  };
  const aAll = [...others.aSolves, ...solves];
  const aBefore = (last?.records === records && last.sOther === sOther ? last.aGroups : null) ?? (await build(aAll.filter((s) => s.id !== solve.id)));
  const aAfter = await build(aAll);
  last = { records, sOther, aGroups: aAfter };
  return upgradedMedals(aBefore, aAfter);
}
