import { getDb } from "@/lib/server/db/client";
import { isPrestigeConfigured } from "@/lib/server/env";
import { handleBattle, N_CB_RATE_MAX } from "@/lib/server/battle";
import { MpError } from "@/lib/server/prestige";
import { clientIpKey } from "@/lib/server/clientIp";
import { takeRoomLimits } from "@/lib/server/roomLimits";
import { cbRequestSchema, N_CB_BODY_MAX_BYTES, type CbErrorCode } from "@/lib/battle/protocol";

export const dynamic = "force-dynamic";

function error(nStatus: number, code: CbErrorCode): Response {
  return Response.json({ error: code }, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** Cube Battle rooms (Tools): no sign-in, a device id + token per player, rate limited per IP address and device. */
export async function POST(request: Request): Promise<Response> {
  // Rooms need only the database, as Manchester Prestige.
  if (!isPrestigeConfigured()) return error(503, "unavailable");
  if (Number(request.headers.get("content-length") ?? 0) > N_CB_BODY_MAX_BYTES) return error(413, "invalid");
  const sBody = await request.text();
  if (sBody.length > N_CB_BODY_MAX_BYTES) return error(413, "invalid");
  let raw: unknown;
  try {
    raw = JSON.parse(sBody);
  } catch {
    return error(400, "invalid");
  }
  const parsed = cbRequestSchema.safeParse(raw);
  if (!parsed.success) return error(400, "invalid");
  try {
    const db = getDb();
    if (!(await takeRoomLimits(db, "cb", clientIpKey(request), parsed.data.pid, N_CB_RATE_MAX, parsed.data.action === "create", Date.now()))) return error(429, "rate");
    return Response.json(await handleBattle(db, parsed.data, Date.now()), { headers: { "Cache-Control": "no-store" } });
  } catch (cause: unknown) {
    if (cause instanceof MpError) return error(cause.nStatus, cause.code);
    // Logged without request data (no personal data in logs).
    console.error("Battle request failed:", cause instanceof Error ? cause.message : String(cause));
    return error(500, "server");
  }
}
