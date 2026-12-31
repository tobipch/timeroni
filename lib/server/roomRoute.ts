import type * as z from "zod/mini";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isPrestigeConfigured } from "@/lib/server/env";
import { clientIpKey } from "@/lib/server/clientIp";
import { takeRoomLimits, type RoomTool } from "@/lib/server/roomLimits";
import { RoomError } from "@/lib/server/rooms";
import type { MpErrorCode } from "@/lib/prestige/protocol";
import type { Db } from "@/lib/server/sync";

function error(nStatus: number, code: MpErrorCode): Response {
  return Response.json({ error: code }, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

interface RoomApi<Req extends { action: string; pid: string }> {
  sTool: RoomTool;
  schema: z.ZodMiniType<Req>;
  nBodyMaxBytes: number;
  /** Requests per minute and device. */
  nRateMax: number;
  handle: (db: Db, request: Req, nNow: number) => Promise<unknown>;
}

/**
 * POST of a rooms API (Tools: Manchester Prestige, Cube Battle, Playground and Battle royale): no sign-in, a device id + token per player,
 * body size checked, rate limited per IP address and device. Rooms need only the database.
 */
export async function postRoom<Req extends { action: string; pid: string }>(request: Request, api: RoomApi<Req>): Promise<Response> {
  if (!isPrestigeConfigured() || isDbPaused()) return error(503, "unavailable");
  if (Number(request.headers.get("content-length") ?? 0) > api.nBodyMaxBytes) return error(413, "invalid");
  const sBody = await request.text();
  if (sBody.length > api.nBodyMaxBytes) return error(413, "invalid");
  let raw: unknown;
  try {
    raw = JSON.parse(sBody);
  } catch {
    return error(400, "invalid");
  }
  const parsed = api.schema.safeParse(raw);
  if (!parsed.success) return error(400, "invalid");
  try {
    const db = getDb();
    if (!(await takeRoomLimits(db, api.sTool, clientIpKey(request), parsed.data.pid, api.nRateMax, parsed.data.action, Date.now()))) return error(429, "rate");
    return Response.json(await api.handle(db, parsed.data, Date.now()), { headers: { "Cache-Control": "no-store" } });
  } catch (cause: unknown) {
    if (cause instanceof RoomError) return error(cause.nStatus, cause.code);
    // Logged without request data (no personal data in logs).
    console.error(`Room request failed (${api.sTool}):`, cause instanceof Error ? cause.message : String(cause));
    return error(500, "server");
  }
}
