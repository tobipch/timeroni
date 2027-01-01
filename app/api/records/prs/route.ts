import { newOfficialPrs, wcaCompetitionsSchema, wcaResultsSchema } from "@/lib/official/prs";
import { isWcaId, limitRecords } from "@/lib/server/recordsLimit";
import { N_BACKGROUND_TIMEOUT_MS, wcaJson } from "@/lib/server/wca";

export const dynamic = "force-dynamic";

/** The new official PRs of a WCA profile (`?wca=2016ABCD01`), from the WCA's public results. Nothing is stored. */
export async function GET(request: Request): Promise<Response> {
  const sWcaId = new URL(request.url).searchParams.get("wca") ?? "";
  if (!isWcaId(sWcaId)) return Response.json({ sError: "Give a WCA ID." }, { status: 400 });
  try {
    const limited = await limitRecords(request);
    if (limited) return limited;
    const [results, competitions] = await Promise.all([wcaJson(`/persons/${sWcaId}/results`, true, N_BACKGROUND_TIMEOUT_MS), wcaJson(`/persons/${sWcaId}/competitions`, true, N_BACKGROUND_TIMEOUT_MS)]);
    const aPrs = newOfficialPrs(wcaResultsSchema.parse(results), wcaCompetitionsSchema.parse(competitions), Date.now());
    return Response.json({ aPrs }, { headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    console.error("Official PRs", error);
    return Response.json({ sError: "WCA results are not available right now." }, { status: 502 });
  }
}
