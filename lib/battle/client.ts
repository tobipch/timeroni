import { z } from "zod";
import { cbResponseSchema, type CbErrorCode, type CbRequest, type CbResponse, type CbRoomState } from "@/lib/battle/protocol";
import { postRoomApi, randomId } from "@/lib/prestige/client";
import { codeSchema } from "@/lib/prestige/protocol";

/**
 * Cube Battle in the browser: the device identity (random player id + secret token, name, last room) in
 * localStorage and the API calls. Not synced, not exported.
 */
const S_KEY = "timeroni.battle.v1";

const identitySchema = z.object({
  pid: z.string().regex(/^[A-Za-z0-9_-]{16,32}$/),
  token: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/),
  name: z.string().catch(""),
  room: codeSchema.nullable().catch(null),
});
export type CbIdentity = z.infer<typeof identitySchema>;

export function loadBattleIdentity(): CbIdentity {
  try {
    const sRaw = localStorage.getItem(S_KEY);
    const parsed = sRaw ? identitySchema.safeParse(JSON.parse(sRaw)) : null;
    if (parsed?.success) return parsed.data;
  } catch (cause: unknown) {
    // Broken JSON or storage blocked (private mode): a new identity for this visit.
    console.warn("Battle identity not readable:", cause);
  }
  const identity: CbIdentity = { pid: randomId(12), token: randomId(32), name: "", room: null };
  saveBattleIdentity(identity);
  return identity;
}

export function saveBattleIdentity(identity: CbIdentity): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(identity));
  } catch (cause: unknown) {
    // Storage blocked: the identity lives for this visit only.
    console.warn("Battle identity not saved:", cause);
  }
}

export type CbCallResult = { bOk: true; response: CbResponse } | { bOk: false; code: CbErrorCode | "offline" };

export const callBattle = (request: CbRequest): Promise<CbCallResult> => postRoomApi("/api/battle", request, cbResponseSchema);

/** A new answer on top of the state the client has: rounds after nSinceRound are added. */
export function mergeBattleState(current: CbRoomState | null, response: CbResponse): CbRoomState | null {
  if (response.bUnchanged) return current;
  const next = response.state;
  if (!current || current.code !== next.code) return next;
  const nFirst = next.rounds[0]?.n ?? Infinity;
  return { ...next, rounds: [...current.rounds.filter((r) => r.n < nFirst), ...next.rounds] };
}

export const lastBattleRound = (state: CbRoomState | null): number => state?.rounds[state.rounds.length - 1]?.n ?? 0;
