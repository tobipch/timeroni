import { feedbackRequestSchema } from "@/lib/feedback/protocol";
import { auth } from "@/lib/server/auth";
import { clientIpKey } from "@/lib/server/clientIp";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isPrestigeConfigured, isSyncConfigured } from "@/lib/server/env";
import { addFeedback } from "@/lib/server/feedback";
import { ensureUser } from "@/lib/server/sync";

export const dynamic = "force-dynamic";

const N_BODY_MAX = 8000;

function empty(nStatus: number): Response {
  return new Response(null, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** The signed-in account, if the form announced it (older app versions promised to send without a name). */
async function accountId(bWithAccount: boolean, nNow: number): Promise<string | null> {
  if (!bWithAccount || !isSyncConfigured()) return null;
  const user = (await auth())?.user;
  if (!user?.id) return null;
  await ensureUser(getDb(), { id: user.id, wcaId: (user as { wcaId?: string | null }).wcaId ?? null, name: user.name ?? "", avatarUrl: user.image ?? null }, nNow);
  return user.id;
}

/** One feedback, no sign-in needed; the IP only as a hashed rate-limit key. */
export async function POST(request: Request): Promise<Response> {
  if (!isPrestigeConfigured() || isDbPaused()) return empty(503);
  const sBody = await request.text();
  if (sBody.length > N_BODY_MAX) return empty(413);
  let raw: unknown;
  try {
    raw = JSON.parse(sBody);
  } catch {
    // A broken body is the client's problem: nothing to store.
    return empty(400);
  }
  const parsed = feedbackRequestSchema.safeParse(raw);
  if (!parsed.success) return empty(400);
  try {
    const nNow = Date.now();
    const sUserId = await accountId(parsed.data.bWithAccount, nNow);
    return empty((await addFeedback(getDb(), parsed.data, clientIpKey(request), nNow, sUserId)) ? 204 : 429);
  } catch (error: unknown) {
    // Logged without the text.
    console.error("Feedback", error instanceof Error ? error.name : "failed");
    return empty(500);
  }
}
