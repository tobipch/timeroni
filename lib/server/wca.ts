import { personalValues, wcaPersonalSchema, wcaRecordsSchema } from "@/lib/records/records";

/** The WCA's public API (record crowns, Weekly Competition). Public data only; nothing is stored. */

const S_WCA_API = "https://www.worldcubeassociation.org/api/v0";
/** The WCA's results change a few times a week: refreshed at most once a day (Next's data cache). */
const N_REVALIDATE_S = 86_400;
/** The Weekly Competition does not make its user wait for the WCA. */
const N_TIMEOUT_MS = 5000;
/** Crowns and official PRs load in the background; results of a profile with many competitions take the WCA seconds. */
export const N_BACKGROUND_TIMEOUT_MS = 20_000;

/** bFresh: past the data cache, which answers a rarely asked path with an old copy first (devices ask for a profile once a day). */
export async function wcaJson(sPath: string, bFresh = false, nTimeoutMs = N_TIMEOUT_MS): Promise<unknown> {
  const response = await fetch(`${S_WCA_API}${sPath}`, { ...(bFresh ? { cache: "no-store" } : { next: { revalidate: N_REVALIDATE_S } }), headers: { Accept: "application/json" }, signal: AbortSignal.timeout(nTimeoutMs) });
  if (!response.ok) throw new Error(`WCA answered ${response.status}`);
  return response.json();
}

/** A single and an average in WCA units, as far as there are any. */
export interface WcaPair {
  nSingle: number | null;
  nAverage: number | null;
}
export interface WcaLookup {
  worldRecord: (sEvent: string) => Promise<WcaPair>;
  personalRecord: (sWcaId: string | null, sEvent: string) => Promise<WcaPair>;
}

const NONE: WcaPair = { nSingle: null, nAverage: null };

/** Unknown (null) when the WCA cannot be reached: the competition goes on without it. */
async function orNone(sWhat: string, load: () => Promise<WcaPair>): Promise<WcaPair> {
  try {
    return await load();
  } catch (error: unknown) {
    console.error(`WCA ${sWhat}`, error instanceof Error ? error.message : String(error));
    return NONE;
  }
}

export const wcaLookup: WcaLookup = {
  worldRecord: (sEvent) =>
    orNone("records", async () => {
      const pair = wcaRecordsSchema.parse(await wcaJson("/records")).world_records[sEvent];
      return { nSingle: pair?.single ?? null, nAverage: pair?.average ?? null };
    }),
  personalRecord: (sWcaId, sEvent) =>
    sWcaId === null || !/^\d{4}[A-Z]{4}\d{2}$/.test(sWcaId)
      ? Promise.resolve(NONE)
      : orNone("person", async () => {
          const pair = personalValues(wcaPersonalSchema.parse(await wcaJson(`/persons/${sWcaId}`)))[sEvent];
          return { nSingle: pair?.single ?? null, nAverage: pair?.average ?? null };
        }),
};
