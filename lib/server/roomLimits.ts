import { pruneRateLimits, takeRateLimit, type Db } from "@/lib/server/sync";

/** Requests per minute and IP address for one room tool (a club on one Wi-Fi: 20 devices polling every 2 s). */
export const N_ROOM_IP_RATE_MAX = 600;
/** New rooms per hour and IP address for one room tool (user decision 2026-12-07: 50). */
export const N_ROOM_CREATE_IP_MAX = 50;
/** Joins per hour and IP address in races and Battle royale: their rooms have messages, so nobody should find one by trying codes (331,776 of them). */
export const N_ROOM_JOIN_IP_MAX = 300;
export const N_HOUR_MS = 3_600_000;

/** Manchester Prestige, Cube Battle, races with Battle royale. */
export type RoomTool = "mp" | "cb" | "pg";

/**
 * Rate limits of the room tools (Manchester Prestige "mp", Cube Battle "cb", races and Battle royale "pg"): per IP address first (player
 * ids are made up by the client, so a limit per player id alone can be dodged), then per player id.
 * Creating a room also clears old rate limit rows.
 */
export async function takeRoomLimits(db: Db, sTool: RoomTool, sIpKey: string, sPid: string, nPidMax: number, sAction: string, nNow: number): Promise<boolean> {
  if (!(await takeRateLimit(db, `ip${sTool}:${sIpKey}`, nNow, N_ROOM_IP_RATE_MAX))) return false;
  if (sTool === "pg" && sAction === "join" && !(await takeRateLimit(db, `join${sTool}:${sIpKey}`, nNow, N_ROOM_JOIN_IP_MAX, N_HOUR_MS))) return false;
  if (sAction === "create") {
    await pruneRateLimits(db, nNow);
    if (!(await takeRateLimit(db, `new${sTool}:${sIpKey}`, nNow, N_ROOM_CREATE_IP_MAX, N_HOUR_MS))) return false;
  }
  return takeRateLimit(db, `${sTool}:${sPid}`, nNow, nPidMax);
}
