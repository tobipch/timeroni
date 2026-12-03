import { z } from "zod";
import type { MpLang } from "@/lib/prestige/i18n";
import { codeSchema, mpResponseSchema, type MpErrorCode, type MpRequest, type MpResponse, type MpRoomState } from "@/lib/prestige/protocol";

/**
 * Manchester Prestige in the browser: the device identity (random player id + secret token, name,
 * language, last room) in localStorage and the API calls. Not synced, not exported.
 */
const S_KEY = "timeroni.prestige.v1";

const identitySchema = z.object({
  pid: z.string(),
  token: z.string(),
  name: z.string().catch(""),
  lang: z.enum(["de", "en"]).catch("de"),
  room: codeSchema.nullable().catch(null),
  /** Sounds of the effects (switch in the room). */
  bSound: z.boolean().catch(true),
  /** The secret journey is unlocked on this device (a won hard or extreme journey). */
  bSecret: z.boolean().catch(false),
});
export type MpIdentity = z.infer<typeof identitySchema>;

export function randomId(nBytes: number): string {
  const a = new Uint8Array(nBytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fresh(): MpIdentity {
  return { pid: randomId(12), token: randomId(32), name: "", lang: "de", room: null, bSound: true, bSecret: false };
}

export function loadIdentity(): MpIdentity {
  try {
    const sRaw = localStorage.getItem(S_KEY);
    const parsed = sRaw ? identitySchema.safeParse(JSON.parse(sRaw)) : null;
    if (parsed?.success && /^[A-Za-z0-9_-]{16,32}$/.test(parsed.data.pid) && /^[A-Za-z0-9_-]{32,64}$/.test(parsed.data.token)) return parsed.data;
  } catch (cause: unknown) {
    // Broken JSON or storage blocked (private mode): a new identity for this visit.
    console.warn("Prestige identity not readable:", cause);
  }
  const identity = fresh();
  saveIdentity(identity);
  return identity;
}

export function saveIdentity(identity: MpIdentity): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(identity));
  } catch (cause: unknown) {
    // Storage blocked: the identity lives for this visit only.
    console.warn("Prestige identity not saved:", cause);
  }
}

export type MpCallResult = { bOk: true; response: MpResponse } | { bOk: false; code: MpErrorCode | "offline" };

/** POST to a rooms API (Manchester Prestige, Cube Battle): the parsed answer or an error code. */
export async function postRoomApi<T>(sUrl: string, request: unknown, schema: z.ZodType<T>): Promise<{ bOk: true; response: T } | { bOk: false; code: MpErrorCode | "offline" }> {
  let res: Response;
  try {
    res = await fetch(sUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), cache: "no-store" });
  } catch {
    // Network error: the caller retries.
    return { bOk: false, code: "offline" };
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    // Not JSON (a proxy page, the service worker's offline answer): treated as no connection.
    return { bOk: false, code: res.ok ? "server" : "offline" };
  }
  if (!res.ok) {
    const parsed = z.object({ error: z.enum(["invalid", "room", "auth", "rate", "unavailable", "server"]) }).safeParse(body);
    return { bOk: false, code: parsed.success ? parsed.data.error : "server" };
  }
  const parsed = schema.safeParse(body);
  return parsed.success ? { bOk: true, response: parsed.data } : { bOk: false, code: "server" };
}

export const callPrestige = (request: MpRequest): Promise<MpCallResult> => postRoomApi("/api/prestige", request, mpResponseSchema);

/** A new answer on top of the state the client has: rounds after nSinceRound are added. */
export function mergeState(current: MpRoomState | null, response: MpResponse): MpRoomState | null {
  if (response.bUnchanged) return current;
  const next = response.state;
  if (!current || current.code !== next.code) return next;
  const nLast = next.rounds[0]?.n ?? Infinity;
  return { ...next, rounds: [...current.rounds.filter((r) => r.n < nLast), ...next.rounds] };
}

export const lastRoundOf = (state: MpRoomState | null): number => state?.rounds[state.rounds.length - 1]?.n ?? 0;

export type { MpLang };
