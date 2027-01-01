import * as z from "zod/mini";
import { friendsStateSchema, type FriendsError, type FriendsRequest, type FriendsState } from "@/lib/friends/protocol";
import { timeoutSignal } from "@/lib/platform/timeoutSignal";

/* The friends in the browser: the API call. */

const N_TIMEOUT_MS = 15_000;
const errorSchema = z.object({ error: z.enum(["unavailable", "signin", "rate", "invalid", "full", "gone", "server"]) });
export type FriendsProblem = FriendsError | "offline";
export type FriendsResult = { bOk: true; state: FriendsState } | { bOk: false; code: FriendsProblem };

export async function callFriends(request: FriendsRequest): Promise<FriendsResult> {
  try {
    const response = await fetch("/api/friends", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), signal: timeoutSignal(N_TIMEOUT_MS) });
    const raw: unknown = await response.json();
    if (!response.ok) {
      const parsed = errorSchema.safeParse(raw);
      return { bOk: false, code: parsed.success ? parsed.data.error : "server" };
    }
    const parsed = friendsStateSchema.safeParse(raw);
    if (parsed.success) return { bOk: true, state: parsed.data };
    console.warn("Friends: unexpected answer", parsed.error.issues.slice(0, 3));
    return { bOk: false, code: "server" };
  } catch (cause: unknown) {
    // No connection, a timeout or no JSON (a captive portal): tried again with the next request.
    console.warn("Friends: no answer", cause);
    return { bOk: false, code: "offline" };
  }
}
