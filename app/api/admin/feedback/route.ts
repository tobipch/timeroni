import { feedbackArchiveSchema } from "@/lib/feedback/protocol";
import { adminError, refuseNonAdmin } from "@/lib/server/adminRoute";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused } from "@/lib/server/env";
import { archiveFeedback, listFeedback } from "@/lib/server/feedback";

export const dynamic = "force-dynamic";

async function list(bArchive: boolean): Promise<Response> {
  return Response.json(await listFeedback(getDb(), bArchive), { headers: { "Cache-Control": "no-store" } });
}

function failed(cause: unknown): Response {
  console.error("Admin feedback failed:", cause instanceof Error ? cause.message : String(cause));
  return adminError(500, "The feedback list is not available.");
}

/** The feedback of all users, newest first: the inbox, or the archive with ?archive=1 (admins only). */
export async function GET(request: Request): Promise<Response> {
  const refused = await refuseNonAdmin();
  if (refused) return refused;
  try {
    return await list(new URL(request.url).searchParams.get("archive") === "1");
  } catch (cause: unknown) {
    return failed(cause);
  }
}

/** Archives a feedback; answers with the new inbox. */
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
  const parsed = feedbackArchiveSchema.safeParse(raw);
  if (!parsed.success) return adminError(400, "Invalid request.");
  try {
    await archiveFeedback(getDb(), parsed.data.id);
    return await list(false);
  } catch (cause: unknown) {
    return failed(cause);
  }
}
