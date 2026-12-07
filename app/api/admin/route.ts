import { adminStats, isAdmin } from "@/lib/server/admin";
import { auth } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { isSyncConfigured } from "@/lib/server/env";

export const dynamic = "force-dynamic";

function error(nStatus: number, sMessage: string): Response {
  return Response.json({ error: sMessage }, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** The admin page's numbers: only for the WCA IDs in ADMIN_WCA_IDS. Counts, plus WCA ID and name of accounts near the sync record limit. */
export async function GET(): Promise<Response> {
  if (!isSyncConfigured()) return error(503, "Sign-in is not set up on this server.");
  const session = await auth();
  if (!session?.user?.id) return error(401, "Not signed in.");
  if (!isAdmin((session.user as { wcaId?: string | null }).wcaId)) return error(403, "This page is only for admins.");
  try {
    return Response.json(await adminStats(getDb(), Date.now()), { headers: { "Cache-Control": "no-store" } });
  } catch (cause: unknown) {
    console.error("Admin stats failed:", cause instanceof Error ? cause.message : String(cause));
    return error(500, "Could not read the numbers.");
  }
}
