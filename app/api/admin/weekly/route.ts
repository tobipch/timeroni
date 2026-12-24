import { adminError, refuseNonAdmin } from "@/lib/server/adminRoute";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused } from "@/lib/server/env";
import { decideWeekly, weeklyAdminList } from "@/lib/server/weekly";
import { weeklyAdminActionSchema } from "@/lib/weekly/protocol";

export const dynamic = "force-dynamic";

async function list(): Promise<Response> {
  return Response.json(await weeklyAdminList(getDb()), { headers: { "Cache-Control": "no-store" } });
}

function failed(cause: unknown): Response {
  console.error("Admin weekly failed:", cause instanceof Error ? cause.message : String(cause));
  return adminError(500, "The Weekly Competition list is not available.");
}

/** Results of the Weekly Competition that wait for a look, and removed ones (admins only). */
export async function GET(): Promise<Response> {
  const refused = await refuseNonAdmin();
  if (refused) return refused;
  try {
    return await list();
  } catch (cause: unknown) {
    return failed(cause);
  }
}

/** Puts a result into the ranking or takes it out; answers with the new list. */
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
  const parsed = weeklyAdminActionSchema.safeParse(raw);
  if (!parsed.success) return adminError(400, "Invalid request.");
  try {
    await decideWeekly(getDb(), parsed.data);
    return await list();
  } catch (cause: unknown) {
    return failed(cause);
  }
}
