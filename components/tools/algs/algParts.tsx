"use client";
import { useSyncExternalStore } from "react";
import type { AlgCase, AlgSet } from "@/lib/algs/sets";
import { setupMoves } from "@/lib/algs/setupMoves";
import { getSettings, subscribeSettings } from "@/lib/settings/settings";

/* Shared by the Alg Trainer's views: the user's own algorithms, names and the setup line. */

export type Edits = Readonly<Record<string, string>>;
const M_NO_EDITS: Edits = {};
export const editKey = (set: AlgSet, c: AlgCase) => `${set.sId}:${c.sName}`;

/** The user's own algorithms (synced settings). */
export function useEdits(): Edits {
  return useSyncExternalStore(
    subscribeSettings,
    () => getSettings().algEdits,
    () => M_NO_EDITS,
  );
}
export const algOf = (edits: Edits, set: AlgSet, c: AlgCase) => edits[editKey(set, c)] ?? c.sAlg;

/** The moves that set up the case, small under its algorithm (user request). */
export function SetupLine({ set, c, sAlg, sClass }: { set: AlgSet; c: AlgCase; sAlg: string; sClass: string }) {
  return (
    <span className={`mt-0.5 block font-mono break-words text-muted ${sClass}`} data-testid="alg-setup">
      <span className="font-sans">Setup</span> {setupMoves(set, c, sAlg)}
    </span>
  );
}

/** "T perm" for PLL, the case name elsewhere. */
export const caseLabel = (set: AlgSet, sName: string) => (set.sId === "pll" ? `${sName} perm` : sName);
/** In a section (Skewb EG2: "Pi U + skip"), a case is named by what follows the section's name. */
export const shortName = (c: AlgCase) => (c.sSub && c.sName.startsWith(`${c.sSub} / `) ? c.sName.slice(c.sSub.length + 3) : c.sName);
