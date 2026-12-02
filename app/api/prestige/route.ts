import { getDb } from "@/lib/server/db/client";
import { isPrestigeConfigured } from "@/lib/server/env";
import { handlePrestige, MpError, N_MP_RATE_MAX } from "@/lib/server/prestige";
import { takeRateLimit } from "@/lib/server/sync";
import { mpRequestSchema, N_MP_BODY_MAX_BYTES, type MpErrorCode } from "@/lib/prestige/protocol";

export const dynamic = "force-dynamic";

function error(nStatus: number, code: MpErrorCode): Response {
  return Response.json({ error: code }, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** Manchester Prestige rooms (Tools): no sign-in, a device id + token per player, rate limited per device. */
export async function POST(request: Request): Promise<Response> {
  if (!isPrestigeConfigured()) return error(503, "unavailable");
  if (Number(request.headers.get("content-length") ?? 0) > N_MP_BODY_MAX_BYTES) return error(413, "invalid");
  const sBody = await request.text();
  if (sBody.length > N_MP_BODY_MAX_BYTES) return error(413, "invalid");
  let raw: unknown;
  try {
    raw = JSON.parse(sBody);
  } catch {
    return error(400, "invalid");
  }
  const parsed = mpRequestSchema.safeParse(raw);
  if (!parsed.success) return error(400, "invalid");
  try {
    const db = getDb();
    if (!(await takeRateLimit(db, `mp:${parsed.data.pid}`, Date.now(), N_MP_RATE_MAX))) return error(429, "rate");
    return Response.json(await handlePrestige(db, parsed.data, Date.now()), { headers: { "Cache-Control": "no-store" } });
  } catch (cause: unknown) {
    if (cause instanceof MpError) return error(cause.nStatus, cause.code);
    // Logged without request data (no personal data in logs).
    console.error("Prestige request failed:", cause instanceof Error ? cause.message : String(cause));
    return error(500, "server");
  }
}
