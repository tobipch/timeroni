import { adminStats } from "@/lib/server/admin";
import { adminError, refuseNonAdmin } from "@/lib/server/adminRoute";
import { getDb } from "@/lib/server/db/client";

export const dynamic = "force-dynamic";

/** The admin page's numbers: only for the WCA IDs in ADMIN_WCA_IDS. Counts, plus WCA ID and name of accounts near the sync record limit. */
export async function GET(): Promise<Response> {
  const refused = await refuseNonAdmin();
  if (refused) return refused;
  try {
    return Response.json(await adminStats(getDb(), Date.now()), { headers: { "Cache-Control": "no-store" } });
  } catch (cause: unknown) {
    console.error("Admin stats failed:", cause instanceof Error ? cause.message : String(cause));
    return adminError(500, "Could not read the numbers.");
  }
}
