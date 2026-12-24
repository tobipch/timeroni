import { isAdmin } from "@/lib/server/admin";
import { auth } from "@/lib/server/auth";
import { isSyncConfigured } from "@/lib/server/env";

export function adminError(nStatus: number, sMessage: string): Response {
  return Response.json({ error: sMessage }, { status: nStatus, headers: { "Cache-Control": "no-store" } });
}

/** Null for the WCA IDs in ADMIN_WCA_IDS, otherwise the answer that refuses the request. */
export async function refuseNonAdmin(): Promise<Response | null> {
  if (!isSyncConfigured()) return adminError(503, "Sign-in is not set up on this server.");
  const session = await auth();
  if (!session?.user?.id) return adminError(401, "Not signed in.");
  if (!isAdmin((session.user as { wcaId?: string | null }).wcaId)) return adminError(403, "This page is only for admins.");
  return null;
}

/** Whether the request comes from a signed-in admin. */
export const isAdminRequest = async (): Promise<boolean> => (await refuseNonAdmin()) === null;
