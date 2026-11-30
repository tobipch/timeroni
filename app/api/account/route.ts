import { auth } from "@/lib/server/auth";
import { isSyncConfigured } from "@/lib/server/env";
import type { AccountResponse } from "@/lib/sync/account";

export const dynamic = "force-dynamic";

/** Whether sign-in is available here, and the signed-in WCA account (or null). */
export async function GET(): Promise<Response> {
  if (!isSyncConfigured()) return Response.json({ bConfigured: false, user: null } satisfies AccountResponse);
  const session = await auth();
  const user = session?.user;
  const body: AccountResponse = {
    bConfigured: true,
    user: user?.id ? { id: user.id, name: user.name ?? "", image: user.image ?? null, wcaId: (user as { wcaId?: string | null }).wcaId ?? null } : null,
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
