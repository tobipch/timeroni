"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";

// Loaded only for people signed in with WCA.
const OfficialPrWatch = dynamic(() => import("./OfficialPrWatch").then((m) => m.OfficialPrWatch), { ssr: false });

/** Congratulation for a new official PR on the timer screen (user request 2026-12-27). */
export function OfficialPrGate() {
  const bTimer = usePathname() === "/";
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const sWcaId = account.status === "ready" ? account.user?.wcaId : null;
  return bTimer && sWcaId ? <OfficialPrWatch key={sWcaId} sWcaId={sWcaId} /> : null;
}
