"use client";
import { useEffect, useSyncExternalStore } from "react";
import { rememberSignedIn, wasSignedIn } from "@/lib/friends/timerLink";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";

const subscribeNever = () => () => undefined;
let bRemembered: boolean | null = null;
/** Read once per visit: what counts later is the account itself. */
const remembered = (): boolean => (bRemembered ??= wasSignedIn());

/** The friends are for signed-in people; until the account is known, as at the last visit. */
export function useFriendsOn(): boolean {
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const bBefore = useSyncExternalStore(subscribeNever, remembered, () => false);
  const bKnown = account.status === "ready";
  const bSignedIn = bKnown && account.user !== null;
  useEffect(() => {
    if (bKnown) rememberSignedIn(bSignedIn);
  }, [bKnown, bSignedIn]);
  return bKnown ? bSignedIn : bBefore;
}
