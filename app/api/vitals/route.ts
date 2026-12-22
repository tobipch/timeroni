import { clientIpKey } from "@/lib/server/clientIp";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isPrestigeConfigured } from "@/lib/server/env";
import { takeRateLimit } from "@/lib/server/sync";
import { recordVitals } from "@/lib/server/vitals";
import { vitalsReportSchema } from "@/lib/vitals/protocol";

export const dynamic = "force-dynamic";

/** Reports per minute and IP address (one per visit is normal). */
const N_VITALS_IP_RATE_MAX = 20;
const N_BODY_MAX = 1000;

function empty(nStatus: number): Response {
  return new Response(null, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** Speed of one visit (sent with sendBeacon when the page is hidden). Anonymous; the IP only as a hashed rate-limit key. */
export async function POST(request: Request): Promise<Response> {
  if (!isPrestigeConfigured() || isDbPaused()) return empty(204);
  const sBody = await request.text();
  if (sBody.length > N_BODY_MAX) return empty(413);
  let raw: unknown;
  try {
    raw = JSON.parse(sBody);
  } catch {
    // A broken body is the client's problem: nothing to store.
    return empty(400);
  }
  const parsed = vitalsReportSchema.safeParse(raw);
  if (!parsed.success) return empty(400);
  try {
    const db = getDb();
    const nNow = Date.now();
    if (!(await takeRateLimit(db, `ipvit:${clientIpKey(request)}`, nNow, N_VITALS_IP_RATE_MAX))) return empty(429);
    await recordVitals(db, parsed.data, nNow);
    return empty(204);
  } catch (error: unknown) {
    console.error("Vitals", error instanceof Error ? error.message : String(error));
    return empty(500);
  }
}
