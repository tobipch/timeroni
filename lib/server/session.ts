import { auth } from "@/lib/server/auth";
import { ensureUser, type Db } from "@/lib/server/sync";

/*
 * Who asks, for the APIs that are called often. Checking the cookie and making sure that the account row exists takes
 * a good part of such a request, and processor time is the tightest limit of the hosting's free plan: a server
 * instance remembers both for a few minutes. Signing out removes the cookie, so nothing is found for it then.
 */

export interface SessionUser {
  id: string;
  wcaId: string | null;
  name: string;
  avatarUrl: string | null;
}

const N_KEEP_MS = 5 * 60_000;
const N_MAX = 500;
const mKnown = new Map<string, { user: SessionUser; nUntil: number; bStored: boolean }>();

/** The signed-in person of a request, or null. */
export async function sessionUser(request: Request, nNow: number): Promise<SessionUser | null> {
  const sCookie = request.headers.get("cookie");
  if (!sCookie) return null;
  const known = mKnown.get(sCookie);
  if (known && known.nUntil > nNow) return known.user;
  mKnown.delete(sCookie);
  const found = (await auth())?.user as { id?: string; name?: string | null; image?: string | null; wcaId?: string | null } | undefined;
  if (!found?.id) return null;
  const user = { id: found.id, wcaId: found.wcaId ?? null, name: found.name ?? "", avatarUrl: found.image ?? null };
  // The oldest one makes room (a Map keeps the order of insertion).
  if (mKnown.size >= N_MAX) mKnown.delete(mKnown.keys().next().value ?? "");
  mKnown.set(sCookie, { user, nUntil: nNow + N_KEEP_MS, bStored: false });
  return user;
}

/** The account row exists (ensureUser), written at most once per remembered session. */
export async function ensureSessionUser(db: Db, request: Request, user: SessionUser, nNow: number): Promise<void> {
  const known = mKnown.get(request.headers.get("cookie") ?? "");
  if (known?.bStored) return;
  await ensureUser(db, user, nNow);
  if (known) known.bStored = true;
}
