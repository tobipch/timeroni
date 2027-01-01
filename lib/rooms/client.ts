import * as z from "zod/mini";
import { timeoutSignal } from "@/lib/platform/timeoutSignal";
import { pidSchema, tokenSchema, type MpErrorCode } from "@/lib/prestige/protocol";

/**
 * The browser side shared by the rooms tools (Manchester Prestige, Cube Battle, races, Battle royale): the device identity in
 * localStorage (random player id + secret token; not synced, not exported), the API call and the merge of
 * an answer into the state the client has.
 */

export type RoomProblem = MpErrorCode | "offline";
export type RoomCallResult<T> = { bOk: true; response: T } | { bOk: false; code: RoomProblem };
export type RoomResponse<S> = { bUnchanged: true; nVersion: number } | { bUnchanged: false; state: S };
/** A request without an answer counts as "no connection" after this long; polling goes on then. */
const N_TIMEOUT_MS = 15_000;

export interface RoomStateBase {
  code: string;
  nVersion: number;
  /** What only grows: the finished rounds, in races and Battle royale the feed. */
  rounds: readonly { n: number }[];
}
export interface RoomIdentityBase {
  pid: string;
  token: string;
  name: string;
}

/** The identity fields every rooms tool stores (pid and token must have the wire format). */
export const roomIdentityShape = { pid: pidSchema, token: tokenSchema, name: z.catch(z.string(), "") };

function randomId(nBytes: number): string {
  const a = new Uint8Array(nBytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function saveRoomIdentity(sKey: string, identity: RoomIdentityBase): void {
  try {
    localStorage.setItem(sKey, JSON.stringify(identity));
  } catch (cause: unknown) {
    // Storage blocked: the identity lives for this visit only.
    console.warn(`Room identity not saved (${sKey}):`, cause);
  }
}

/** The stored identity, or a new one (saved) when there is none or it is not readable. */
export function loadRoomIdentity<T extends RoomIdentityBase>(sKey: string, schema: z.ZodMiniType<T>, fresh: (sPid: string, sToken: string) => T): T {
  try {
    const sRaw = localStorage.getItem(sKey);
    const parsed = sRaw ? schema.safeParse(JSON.parse(sRaw)) : null;
    if (parsed?.success) return parsed.data;
  } catch (cause: unknown) {
    // Broken JSON or storage blocked (private mode): a new identity for this visit.
    console.warn(`Room identity not readable (${sKey}):`, cause);
  }
  const identity = fresh(randomId(12), randomId(32));
  saveRoomIdentity(sKey, identity);
  return identity;
}

/** POST to a rooms API: the parsed answer or an error code. */
export async function postRoomApi<T>(sUrl: string, request: unknown, schema: z.ZodMiniType<T>): Promise<RoomCallResult<T>> {
  let res: Response;
  try {
    res = await fetch(sUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), cache: "no-store", signal: timeoutSignal(N_TIMEOUT_MS) });
  } catch {
    // Network error or no answer in time: the caller retries.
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

/**
 * A new answer on top of the state the client has: rounds after nSinceRound are added. Answers can arrive in
 * another order than they were asked for (a slow poll after the own result): an older one changes nothing.
 */
export function mergeRoomState<S extends RoomStateBase>(current: S | null, response: RoomResponse<S>): S | null {
  if (response.bUnchanged) return current;
  const next = response.state;
  if (!current || current.code !== next.code) return next;
  if (next.nVersion < current.nVersion) return current;
  const nFirst = next.rounds[0]?.n ?? Infinity;
  return { ...next, rounds: [...current.rounds.filter((r) => r.n < nFirst), ...next.rounds] };
}

export const lastRoundOf = (state: RoomStateBase | null): number => state?.rounds[state.rounds.length - 1]?.n ?? 0;
