import { auth } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isSyncConfigured } from "@/lib/server/env";
import { touchLastSync } from "@/lib/server/admin";
import { ensureUser, handleSync, takeRateLimit } from "@/lib/server/sync";
import { N_BODY_MAX_BYTES, syncRequestSchema } from "@/lib/sync/protocol";

export const dynamic = "force-dynamic";

function error(nStatus: number, sMessage: string): Response {
  return Response.json({ error: sMessage }, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** One sync round (spec): signed-in users only, rate limited, size limited, validated with Zod. */
export async function POST(request: Request): Promise<Response> {
  if (!isSyncConfigured()) return error(503, "Sync is not set up on this server.");
  if (isDbPaused()) return error(503, "Sync is paused for maintenance.");
  const session = await auth();
  const sUserId = session?.user?.id;
  if (!sUserId) return error(401, "Not signed in.");
  const db = getDb();
  const user = session.user;
  await ensureUser(db, { id: sUserId, wcaId: (user as { wcaId?: string | null }).wcaId ?? null, name: user?.name ?? "", avatarUrl: user?.image ?? null }, Date.now());
  if (!(await takeRateLimit(db, sUserId, Date.now()))) return error(429, "Too many sync requests. Try again in a minute.");
  await touchLastSync(db, sUserId, Date.now());
  if (Number(request.headers.get("content-length") ?? 0) > N_BODY_MAX_BYTES) return error(413, "Request too large.");
  const sBody = await request.text();
  if (sBody.length > N_BODY_MAX_BYTES) return error(413, "Request too large.");
  let raw: unknown;
  try {
    raw = JSON.parse(sBody);
  } catch {
    return error(400, "Invalid JSON.");
  }
  const parsed = syncRequestSchema.safeParse(raw);
  if (!parsed.success) return error(400, "Invalid sync request.");
  try {
    return Response.json(await handleSync(db, sUserId, parsed.data), { headers: { "Cache-Control": "no-store" } });
  } catch (cause: unknown) {
    // Logged without request data (no personal data in logs).
    console.error("Sync failed:", cause instanceof Error ? cause.message : String(cause));
    return error(500, "Sync failed on the server.");
  }
}
