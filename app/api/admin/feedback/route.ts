import { feedbackActionSchema } from "@/lib/feedback/protocol";
import { adminError, refuseNonAdmin } from "@/lib/server/adminRoute";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused } from "@/lib/server/env";
import { changeFeedback, listFeedback } from "@/lib/server/feedback";

export const dynamic = "force-dynamic";

async function list(): Promise<Response> {
  return Response.json(await listFeedback(getDb()), { headers: { "Cache-Control": "no-store" } });
}

function failed(cause: unknown): Response {
  console.error("Admin feedback failed:", cause instanceof Error ? cause.message : String(cause));
  return adminError(500, "The feedback list is not available.");
}

/** The feedback of all users, newest first (admins only). */
export async function GET(): Promise<Response> {
  const refused = await refuseNonAdmin();
  if (refused) return refused;
  try {
    return await list();
  } catch (cause: unknown) {
    return failed(cause);
  }
}

/** Marks a feedback as done / not done or deletes it; answers with the new list. */
export async function POST(request: Request): Promise<Response> {
  const refused = await refuseNonAdmin();
  if (refused) return refused;
  if (isDbPaused()) return adminError(503, "The database is paused.");
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    // Not JSON: refused like any other invalid request.
    raw = null;
  }
  const parsed = feedbackActionSchema.safeParse(raw);
  if (!parsed.success) return adminError(400, "Invalid request.");
  try {
    await changeFeedback(getDb(), parsed.data.id, parsed.data.action);
    return await list();
  } catch (cause: unknown) {
    return failed(cause);
  }
}
