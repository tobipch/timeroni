import type { FriendPrefs } from "./protocol";

/*
 * Which sessions friends know about. Two ways to keep it: open (`aShared` null), everything but `aPrivate`, so a new
 * session is shared; or closed, only what is in `aShared`, so a new session stays private. Pure.
 */

export type Sharing = Pick<FriendPrefs, "aPrivate" | "aShared">;
/** Of each list; the server takes no more. */
export const N_SESSION_IDS_MAX = 200;

export const isShared = ({ aPrivate, aShared }: Sharing, sId: string): boolean => (aShared ? aShared.includes(sId) : !aPrivate.includes(sId));

/** `aPrivate` is filled as well: an older version of the app on another device only knows that list. */
const closed = (aShared: string[], aAll: readonly string[]): Sharing => ({ aShared: aShared.slice(0, N_SESSION_IDS_MAX), aPrivate: aAll.filter((s) => !aShared.includes(s)).slice(0, N_SESSION_IDS_MAX) });

/** Shares some of the sessions (`aAll`: every session there is) or keeps them private. */
export function shareSessions(old: Sharing, aAll: readonly string[], aIds: readonly string[], bOn: boolean): Sharing {
  if (old.aShared) return closed(bOn ? [...new Set([...old.aShared, ...aIds])] : old.aShared.filter((s) => !aIds.includes(s)), aAll);
  const aPrivate = bOn ? old.aPrivate.filter((s) => !aIds.includes(s)) : [...new Set([...old.aPrivate, ...aIds])];
  // Too many for the list: the other way round nothing gets shared by accident.
  return aPrivate.length > N_SESSION_IDS_MAX ? closed(aAll.filter((s) => !aPrivate.includes(s)), aAll) : { aPrivate, aShared: null };
}

/** Whether sessions that do not exist yet are shared; the ones there are stay as they are. */
export function shareNew(old: Sharing, aAll: readonly string[], bOn: boolean): Sharing {
  const aShared = aAll.filter((s) => isShared(old, s));
  return bOn ? shareSessions({ aPrivate: [], aShared: null }, aAll, aAll.filter((s) => !aShared.includes(s)), false) : closed(aShared, aAll);
}

/** Every session, also the ones to come. */
export const shareAll = (aAll: readonly string[], bOn: boolean): Sharing => (bOn ? { aPrivate: [], aShared: null } : closed([], aAll));
