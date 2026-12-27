import { clientIpKey } from "./clientIp";
import { getDb } from "./db/client";
import { isDbPaused, isPrestigeConfigured } from "./env";
import { takeRateLimit } from "./sync";

/** Requests per minute and IP address (the app asks once per WCA ID or country and caches the answer). */
const N_RECORDS_IP_RATE_MAX = 30;

export const isWcaId = (s: string): boolean => /^\d{4}[A-Z]{4}\d{2}$/.test(s);

/** Every new WCA ID costs requests to the WCA: limited per IP address (needs the database; without it, no limit). Null = go on. */
export async function limitRecords(request: Request): Promise<Response | null> {
  if (!isPrestigeConfigured() || isDbPaused() || (await takeRateLimit(getDb(), `iprec:${clientIpKey(request)}`, Date.now(), N_RECORDS_IP_RATE_MAX))) return null;
  return Response.json({ sError: "Too many requests. Try again in a minute." }, { status: 429, headers: { "Cache-Control": "no-store" } });
}
