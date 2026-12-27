"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { isTimerIdle } from "@/components/christmas/ChristmasGate";
import { getDataStore } from "@/lib/data/client";
import { isInviteDue } from "@/lib/recap/invite";

// Loaded only while the invitation is due.
const RecapInvite = dynamic(() => import("./RecapInvite").then((m) => m.RecapInvite), { ssr: false });

const N_CHECK_MS = 1000;

/** Invitation to the recap on the timer screen, once per device from 31 December 2026 to 14 January 2027. */
export function RecapGate() {
  const bTimer = usePathname() === "/";
  const [bShow, setShow] = useState(false);
  useEffect(() => {
    if (!bTimer || bShow || !isInviteDue(Date.now())) return;
    const id = window.setInterval(() => {
      const { status, bSolvesComplete } = getDataStore().getSnapshot();
      if (!isInviteDue(Date.now())) window.clearInterval(id);
      else if (status === "ready" && bSolvesComplete && isTimerIdle()) {
        window.clearInterval(id);
        setShow(true);
      }
    }, N_CHECK_MS);
    return () => window.clearInterval(id);
  }, [bTimer, bShow]);
  const onClose = useCallback(() => setShow(false), []);
  return bShow && bTimer ? <RecapInvite canOpen={isTimerIdle} onClose={onClose} /> : null;
}
