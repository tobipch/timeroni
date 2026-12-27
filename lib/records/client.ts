import { useEffect, useSyncExternalStore } from "react";
import * as z from "zod/mini";
import { getDataStore } from "@/lib/data/client";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { timeoutSignal } from "@/lib/platform/timeoutSignal";
import { readPastRecords, rememberPastRecords, replacedRecords, type PastRecord } from "./past";
import { regionRecordsSchema, type RegionRecords } from "./records";

/*
 * Record crowns on the device: the records of the user's country, fetched through /api/records (the WCA's
 * public API) and kept in localStorage, so the crowns also work offline. Refreshed once a day, and when the
 * country source changes (another WCA account, a country picked in Settings).
 */

/** v2: with the personal records. */
const S_KEY = "timeroni.records.v2";
const S_OLD_KEY = "timeroni.records.v1";
const N_MAX_AGE_MS = 24 * 3600_000;
/** After a failed fetch, wait before the next try (offline, WCA down). */
const N_RETRY_MS = 10 * 60_000;
const N_TIMEOUT_MS = 30_000;

const cacheSchema = z.object({ sQuery: z.string().check(z.maxLength(40)), nFetchedAt: z.number().check(z.int(), z.gte(0)), records: regionRecordsSchema });
type Cache = z.infer<typeof cacheSchema>;

let cache: Cache | null | undefined;
/** The last failed fetch; another country is asked for at once. */
let failed: { sQuery: string; nAt: number } | null = null;
let sInFlight: string | null = null;
/** Set after a failed fetch: another try while the app stays open. */
let nRetryTimer: number | null = null;
const listeners = new Set<() => void>();

function readCache(): Cache | null {
  if (cache !== undefined) return cache;
  try {
    const parsed = cacheSchema.safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "null"));
    cache = parsed.success ? parsed.data : null;
  } catch (error) {
    // Unreadable storage: no records until the next fetch (crowns are optional).
    console.warn("Records not readable", error);
    cache = null;
  }
  return cache;
}

function writeCache(next: Cache): void {
  const old = readCache();
  if (old?.sQuery === next.sQuery) rememberPastRecords(replacedRecords(old.records, next.records, next.sQuery, next.nFetchedAt));
  cache = next;
  try {
    localStorage.setItem(S_KEY, JSON.stringify(next));
    localStorage.removeItem(S_OLD_KEY);
  } catch (error) {
    // Storage full or blocked: the records still apply until the page closes.
    console.warn("Records not saved", error);
  }
  for (const listener of listeners) listener();
}

/** The query for the user's records: a country picked in Settings, else that of the signed-in WCA profile, which also gives the PRs. */
function recordsQuery(sCountry: string, sWcaId: string | null | undefined): string | null {
  const aParts = [...(sCountry ? [`country=${sCountry}`] : []), ...(sWcaId ? [`wca=${sWcaId}`] : [])];
  return aParts.length > 0 ? aParts.join("&") : null;
}

async function refresh(sQuery: string): Promise<void> {
  if (sInFlight === sQuery) return;
  sInFlight = sQuery;
  try {
    // The device keeps its own copy for a day; a browser copy could be of an older version without the PRs.
    const response = await fetch(`/api/records?${sQuery}`, { cache: "no-cache", signal: timeoutSignal(N_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    writeCache({ sQuery, nFetchedAt: Date.now(), records: regionRecordsSchema.parse(await response.json()) });
    failed = null;
  } catch (error: unknown) {
    // Offline or the WCA unreachable: keep the old records and try again later.
    failed = { sQuery, nAt: Date.now() };
    if (nRetryTimer !== null) window.clearTimeout(nRetryTimer);
    nRetryTimer = window.setTimeout(() => {
      nRetryTimer = null;
      // Only when nothing else was asked for or loaded since.
      if (failed?.sQuery === sQuery) void refresh(sQuery);
    }, N_RETRY_MS);
    if (navigator.onLine) getDataStore().logError("Records", String(error));
  } finally {
    if (sInFlight === sQuery) sInFlight = null;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The records for the crowns, or null (turned off, no country known yet). Fetches them when missing,
 * older than a day or for another country source.
 */
export function useRecords(): RegionRecords | null {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const current = useSyncExternalStore(subscribe, readCache, () => null);
  const sWcaId = account.status === "ready" ? account.user?.wcaId : null;
  const sQuery = settings.bRecordCrowns ? recordsQuery(settings.sRecordCountry, sWcaId) : null;
  // While it is not known who is signed in (loading, offline), the cached records of the last profile stay valid.
  const bKnown = account.status === "ready";
  const bFits =
    current !== null && sQuery !== null && bKnown
      ? current.sQuery === sQuery
      : current !== null && !bKnown && (settings.sRecordCountry ? current.sQuery.split("&")[0] === `country=${settings.sRecordCountry}` : current.sQuery.startsWith("wca="));

  useEffect(() => {
    // Offline or the account check failed: only a picked country without records yet is asked for.
    if (!sQuery || account.status === "loading" || (!bKnown && bFits)) return;
    const bStale = !current || !bFits || Date.now() - current.nFetchedAt > N_MAX_AGE_MS;
    const bWait = failed !== null && failed.sQuery === sQuery && Date.now() - failed.nAt < N_RETRY_MS;
    if (bStale && !bWait) void refresh(sQuery);
  }, [sQuery, account.status, bKnown, bFits, current]);

  return settings.bRecordCrowns && current && bFits ? current.records : null;
}

/** Older records that still count for the medals: those of the country in use, and of the profile for the PRs. */
export function pastRecordsFor(records: RegionRecords | null): PastRecord[] {
  const sQuery = readCache()?.sQuery;
  return records ? readPastRecords().filter((p) => p.sOwner === (p.level === "pr" ? sQuery : records.sCountryIso2)) : [];
}

/** For Settings: the country and when the records were fetched. */
export function useRecordsInfo(): { sCountry: string; nFetchedAt: number } | null {
  const current = useSyncExternalStore(subscribe, readCache, () => null);
  return current ? { sCountry: current.records.sCountryName, nFetchedAt: current.nFetchedAt } : null;
}
