import * as z from "zod/mini";
import { countryByIso2 } from "@/lib/records/countries";
import { buildRegionRecords, personalValues, wcaPersonalSchema, wcaRecordsSchema, type RegionRecords } from "@/lib/records/records";
import { isWcaId, limitRecords } from "@/lib/server/recordsLimit";
import { N_BACKGROUND_TIMEOUT_MS, wcaJson } from "@/lib/server/wca";

export const dynamic = "force-dynamic";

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
  const bGivenCountry = countryByIso2(sIso2) !== null;
  if (!isWcaId(sWcaId) && !bGivenCountry) return Response.json({ sError: "Give a WCA ID or a country." }, { status: 400 });
  let personal: RegionRecords["personal"];
  try {
    const limited = await limitRecords(request);
    if (limited) return limited;
    if (isWcaId(sWcaId)) {
      const profile = await wcaJson(`/persons/${sWcaId}`, true, N_BACKGROUND_TIMEOUT_MS);
      personal = personalValues(wcaPersonalSchema.parse(profile));
      const { person } = personSchema.parse(profile);
      if (!bGivenCountry) sIso2 = person.country_iso2 ?? person.country?.iso2 ?? "";
    }
    const records = buildRegionRecords(wcaRecordsSchema.parse(await wcaJson("/records", false, N_BACKGROUND_TIMEOUT_MS)), sIso2);
    if (!records) return Response.json({ sError: "The WCA does not list this country." }, { status: 404 });
    return Response.json({ ...records, ...(personal ? { personal } : {}) }, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (error: unknown) {
    console.error("Records", error);
    return Response.json({ sError: "WCA records are not available right now." }, { status: 502 });
  }
}
