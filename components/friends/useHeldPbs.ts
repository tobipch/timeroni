"use client";
import { useEffect, useEffectEvent, useRef } from "react";
import { getDataStore } from "@/lib/data/client";
import { holdPb, isUnchanged, readHeld, writeHeld, type HeldPb } from "@/lib/friends/heldPbs";
import { isShared, type Sharing } from "@/lib/friends/sharing";

/** Not now (a solve is running): looked at again so soon. */
const N_AGAIN_MS = 1000;

/**
 * The PBs that wait until the friends hear of them (lib/friends/heldPbs.ts). `tell` gets each one when its time is up,
 * the own timer is at rest, and its solve is still there, unchanged and in a shared session.
 */
export function useHeldPbs(sMe: string | null, sharing: Sharing | null, isBusy: () => boolean, tell: (held: HeldPb) => void) {
  const heldRef = useRef<HeldPb[]>([]);
  const planRef = useRef<() => void>(() => undefined);
  const keep = (aHeld: HeldPb[]) => {
    heldRef.current = aHeld;
    if (sMe) writeHeld(sMe, aHeld);
  };

  /** One whose time is up; not told (and forgotten) when its solve is gone, changed or private by now. */
  const look = useEffectEvent(async (): Promise<void> => {
    const held = heldRef.current.find((h) => h.nDueAt <= Date.now());
    if (!held || !sharing || isBusy()) return;
    const { solve } = held;
    const bTell = !solve || (isShared(sharing, solve.sessionId) && isUnchanged(held, await getDataStore().getSolvesSince([solve.sessionId], solve.createdAt)));
    // Changed or taken back while it was looked up: the new one is looked at next.
    if (!heldRef.current.includes(held)) return;
    keep(heldRef.current.filter((h) => h !== held));
    if (bTell) tell(held);
  });

  useEffect(() => {
    if (!sMe) return;
    let nTimeout = 0;
    let bGone = false;
    const plan = () => {
      window.clearTimeout(nTimeout);
      if (bGone || heldRef.current.length === 0) return;
      const nDueAt = Math.min(...heldRef.current.map((h) => h.nDueAt));
      nTimeout = window.setTimeout(() => void look().catch((cause: unknown) => getDataStore().logError("Friends PB", String(cause))).finally(plan), Math.max(N_AGAIN_MS, nDueAt - Date.now()));
    };
    planRef.current = plan;
    const aNew = heldRef.current;
    heldRef.current = [...readHeld(sMe, Date.now()).filter((h) => !aNew.some((n) => n.id === h.id)), ...aNew];
    plan();
    return () => {
      bGone = true;
      window.clearTimeout(nTimeout);
    };
  }, [sMe]);

  return {
    hold: (next: Omit<HeldPb, "nDueAt">) => {
      keep(holdPb(heldRef.current, next, Date.now()));
      planRef.current();
    },
    isHeld: (sId: string): boolean => heldRef.current.some((h) => h.id === sId),
  };
}
