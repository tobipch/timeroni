import * as z from "zod/mini";
import { countryByIso2 } from "@/lib/records/countries";
import { buildRegionRecords, personalValues, wcaPersonalSchema, wcaRecordsSchema, type RegionRecords } from "@/lib/records/records";
import { clientIpKey } from "@/lib/server/clientIp";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isPrestigeConfigured } from "@/lib/server/env";
import { takeRateLimit } from "@/lib/server/sync";
import { wcaJson } from "@/lib/server/wca";

export const dynamic = "force-dynamic";

const RE_WCA_ID = /^\d{4}[A-Z]{4}\d{2}$/;
/** Requests per minute and IP address (the app asks once per WCA ID or country and caches the answer). */
const N_RECORDS_IP_RATE_MAX = 30;

const personSchema = z.object({
  person: z.object({ country_iso2: z.optional(z.string()), country: z.optional(z.object({ iso2: z.string() })) }),
});

/**
 * Record crowns: the NR / CR / WR of every event for one country, from the WCA's public API. The country
 * comes from a WCA profile (`?wca=2016ABCD01`) or is given (`?country=CH`, which wins). With a profile also
 * its official personal records (PR crowns). Public data only; nothing is stored.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const sWcaId = params.get("wca") ?? "";
  let sIso2 = params.get("country") ?? "";
  if (!RE_WCA_ID.test(sWcaId) && !countryByIso2(sIso2)) return Response.json({ sError: "Give a WCA ID or a country." }, { status: 400 });
  const bGivenCountry = countryByIso2(sIso2) !== undefined;
  let personal: RegionRecords["personal"];
  try {
    // Every new WCA ID costs a request to the WCA: limited per IP address (needs the database; without it, no limit).
    if (isPrestigeConfigured() && !isDbPaused() && !(await takeRateLimit(getDb(), `iprec:${clientIpKey(request)}`, Date.now(), N_RECORDS_IP_RATE_MAX))) {
      return Response.json({ sError: "Too many requests. Try again in a minute." }, { status: 429, headers: { "Cache-Control": "no-store" } });
    }
    if (RE_WCA_ID.test(sWcaId)) {
      const profile = await wcaJson(`/persons/${sWcaId}`);
      personal = personalValues(wcaPersonalSchema.parse(profile));
      const { person } = personSchema.parse(profile);
      if (!bGivenCountry) sIso2 = person.country_iso2 ?? person.country?.iso2 ?? "";
    }
    const records = buildRegionRecords(wcaRecordsSchema.parse(await wcaJson("/records")), sIso2);
    if (!records) return Response.json({ sError: "The WCA does not list this country." }, { status: 404 });
    return Response.json({ ...records, ...(personal ? { personal } : {}) }, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (error: unknown) {
    console.error("Records", error);
    return Response.json({ sError: "WCA records are not available right now." }, { status: 502 });
  }
}
