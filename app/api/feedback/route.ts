import { feedbackRequestSchema } from "@/lib/feedback/protocol";
import { clientIpKey } from "@/lib/server/clientIp";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isPrestigeConfigured } from "@/lib/server/env";
import { addFeedback } from "@/lib/server/feedback";

export const dynamic = "force-dynamic";

const N_BODY_MAX = 8000;

function empty(nStatus: number): Response {
  return new Response(null, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** One feedback, no sign-in; the IP only as a hashed rate-limit key. */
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
    return empty((await addFeedback(getDb(), parsed.data, clientIpKey(request), Date.now())) ? 204 : 429);
  } catch (error: unknown) {
    // Logged without the text.
    console.error("Feedback", error instanceof Error ? error.name : "failed");
    return empty(500);
  }
}
