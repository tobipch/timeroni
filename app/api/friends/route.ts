import { friendsRequestSchema, N_FRIENDS_BODY_MAX, type FriendsError } from "@/lib/friends/protocol";
import { auth } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isSyncConfigured } from "@/lib/server/env";
import { FriendsRefused, handleFriends, takeFriendsLimit } from "@/lib/server/friends";
import { ensureUser } from "@/lib/server/sync";

export const dynamic = "force-dynamic";

const M_STATUS: Record<FriendsError, number> = { unavailable: 503, signin: 401, rate: 429, invalid: 400, full: 409, gone: 409, server: 500 };
const refuse = (error: FriendsError): Response => Response.json({ error }, { status: M_STATUS[error], headers: { "Cache-Control": "no-store" } });

/** Friends: signed-in WCA accounts only (lib/server/friends.ts). */
export async function POST(request: Request): Promise<Response> {
  if (!isSyncConfigured() || isDbPaused()) return refuse("unavailable");
  const session = await auth();
  const user = session?.user as { id?: string; name?: string | null; image?: string | null; wcaId?: string | null } | undefined;
  if (!user?.id) return refuse("signin");
  const sBody = await request.text();
  if (sBody.length > N_FRIENDS_BODY_MAX) return refuse("invalid");
  let raw: unknown;
  try {
    raw = JSON.parse(sBody);
  } catch {
    // Not JSON: refused like any other invalid request.
    raw = null;
  }
  const parsed = friendsRequestSchema.safeParse(raw);
  if (!parsed.success) return refuse("invalid");
  try {
    const db = getDb();
    const nNow = Date.now();
    if (!(await takeFriendsLimit(db, user.id, parsed.data.action, nNow))) return refuse("rate");
    await ensureUser(db, { id: user.id, wcaId: user.wcaId ?? null, name: user.name ?? "", avatarUrl: user.image ?? null }, nNow);
    return Response.json(await handleFriends(db, user.id, parsed.data, nNow), { headers: { "Cache-Control": "no-store" } });
  } catch (cause: unknown) {
    if (cause instanceof FriendsRefused) return refuse(cause.code);
    // Logged without request data (no personal data in logs).
    console.error("Friends", cause instanceof Error ? cause.message : String(cause));
    return refuse("server");
  }
}
