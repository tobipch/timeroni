import { clientIpKey } from "@/lib/server/clientIp";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isPrestigeConfigured } from "@/lib/server/env";
import { takeRateLimit } from "@/lib/server/sync";
import { recordSignals } from "@/lib/server/signals";
import { signalsReportSchema } from "@/lib/signals/protocol";

export const dynamic = "force-dynamic";

/** Reports per minute and IP address (one each time the app is left). */
const N_SIGNALS_IP_RATE_MAX = 20;
const N_BODY_MAX = 4000;

function empty(nStatus: number): Response {
  return new Response(null, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** Problems of one visit (sent with sendBeacon when the page is hidden). Anonymous; the IP only as a hashed rate-limit key. */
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
  const parsed = signalsReportSchema.safeParse(raw);
  if (!parsed.success) return empty(400);
  try {
    const db = getDb();
    const nNow = Date.now();
    if (!(await takeRateLimit(db, `ipsig:${clientIpKey(request)}`, nNow, N_SIGNALS_IP_RATE_MAX))) return empty(429);
    await recordSignals(db, parsed.data, nNow);
    return empty(204);
  } catch (error: unknown) {
    console.error("Signals", error instanceof Error ? error.message : String(error));
    return empty(500);
  }
}
