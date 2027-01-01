"use client";
import { Fragment, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronRightIcon } from "@/components/Icons";
import { bldMoves } from "@/lib/algs/bld";
import { shownAlg } from "@/lib/algs/check";
import type { AlgCase, AlgSet } from "@/lib/algs/sets";
import { setupMoves } from "@/lib/algs/setupMoves";
import { sq1Turns } from "@/lib/algs/sq1";
import { getSettings, subscribeSettings } from "@/lib/settings/settings";

/* Shared by the Alg Trainer's views: the user's own algorithms, names and the setup line. */

/** The user's own algorithms of one set, by case name. */
export type Edits = Readonly<Record<string, string>>;
const M_NO_EDITS: Edits = {};
/** sSetKey is the key of the set in the picker: "ohpll" has its own algorithms, apart from "pll". */
export const editKey = (sSetKey: string, c: AlgCase) => `${sSetKey}:${c.sName}`;

/** The user's own algorithms (synced settings) of a set. */
export function useEdits(sSetKey: string): Edits {
  const all = useSyncExternalStore(
    subscribeSettings,
    () => getSettings().algEdits,
    () => M_NO_EDITS,
  );
  return useMemo(() => {
    const sPrefix = `${sSetKey}:`;
    return Object.fromEntries(Object.entries(all).flatMap(([sKey, sAlg]) => (sKey.startsWith(sPrefix) ? [[sKey.slice(sPrefix.length), sAlg]] : [])));
  }, [all, sSetKey]);
}
export const algOf = (edits: Edits, set: AlgSet, c: AlgCase) => shownAlg(set, c, edits[c.sName]);

/** Square-1 turns break only after a slice, never inside "-3,-3". */
function SliceText({ sMoves }: { sMoves: string }) {
  return sMoves.split(/(?<=\/)/).map((s, i) => (
    <Fragment key={i}>
      <span className="whitespace-nowrap">{s}</span>
      <wbr />
    </Fragment>
  ));
}

/** An algorithm as text; Square-1 in plain turns ("1,0 / 3,3 / ...") breaks only after a slice. */
export const AlgText = ({ sAlg }: { sAlg: string }) => (/\d,.*\//.test(sAlg) ? <SliceText sMoves={sAlg} /> : sAlg);

/** The order new cases come in Learn: the short ones of a very large set first (Square-1 PBL, the sheet's advice). */
export function learnOrder(set: AlgSet, aCases: readonly AlgCase[]): string[] {
  const aNames = (a: readonly AlgCase[]) => a.map((c) => c.sName);
  return set.aGroups ? set.aGroups.flatMap((sGroup) => aNames(aCases.filter((c) => c.sGroup === sGroup))) : aNames(aCases);
}

/**
 * The moves that set up the case, small under its algorithm (user request). Square-1 also spells the sheet's
 * short notation out in turns, unless the algorithm is not to be seen yet (bQuestion).
 */
export function SetupLine({ set, c, sAlg, sClass, bQuestion = false }: { set: AlgSet; c: AlgCase; sAlg: string; sClass: string; bQuestion?: boolean }) {
  const line = (
    <span className={`mt-0.5 block font-mono break-words text-muted ${sClass}`} data-testid="alg-setup">
      <span className="font-sans">Setup</span> {set.puzzle === "sq1" ? <SliceText sMoves={setupMoves(set, c, sAlg)} /> : setupMoves(set, c, sAlg)}
    </span>
  );
  // 3BLD: a commutator is spelled out below it.
  if (set.puzzle === "bld" && !bQuestion && /[:,]/.test(sAlg))
    return (
      <>
        <span className={`mt-0.5 block font-mono break-words text-muted ${sClass}`} data-testid="alg-moves">
          <span className="font-sans">Moves</span> {spelledOut(c, sAlg)}
        </span>
        {line}
      </>
    );
  if (set.puzzle !== "sq1" || bQuestion || sAlg.includes(",")) return line;
  return (
    <>
      <span className={`mt-0.5 block font-mono break-words text-muted ${sClass}`} data-testid="alg-turns">
        <span className="font-sans">Turns</span> <SliceText sMoves={sq1Turns(sAlg)} />
      </span>
      {line}
    </>
  );
}

/** The turns of a 3BLD algorithm without the ones that only finish the cube. */
export const spelledOut = (c: AlgCase, sAlg: string) => bldMoves({ ...c, bld: undefined }, sAlg);

/** "T perm" for PLL, "UF AB" for 3BLD, the case name elsewhere. */
export const caseLabel = (set: AlgSet, c: AlgCase) => c.bld?.sLabel ?? (set.sId === "pll" ? `${c.sName} perm` : c.sName);
/** 3BLD: the target stickers. In a section (Skewb EG2: "Pi U + skip"), a case is named by what follows the section's name. */
export const shortName = (c: AlgCase) => c.bld?.sPieces ?? (c.sSub && c.sName.startsWith(`${c.sSub} / `) ? c.sName.slice(c.sSub.length + 3) : c.sName);

/** The group of a case ("Even", "Adjacent"), null where the case or the set is already named after it ("Sune 3"). */
export const groupLabel = (set: AlgSet, c: AlgCase): string | null => (c.sGroup === set.sName || caseLabel(set, c).startsWith(`${c.sGroup} `) ? null : c.sGroup);

/** The group beside a case's name (user request: seen at a glance wherever the algorithm shows). */
export function GroupTag({ set, c }: { set: AlgSet; c: AlgCase }) {
  const sGroup = groupLabel(set, c);
  return sGroup && <span className="rounded bg-surface-2 px-1.5 py-0.5 font-sans text-[13px] leading-tight font-semibold" data-testid="alg-group">{sGroup}</span>;
}

/** The group under the name in the grids. */
export function GroupLine({ set, c }: { set: AlgSet; c: AlgCase }) {
  const sGroup = groupLabel(set, c);
  return sGroup && <span className="text-center text-xs leading-tight text-muted" data-testid="alg-group">{sGroup}</span>;
}

/**
 * The subgroups of a very large set (Square-1 PBL: 22 or 21 cases per top case) as rows that open one by one;
 * nothing of a closed row is on the page. bOpenAll: search results, all open.
 */
export function FoldedCases({ aCases, icon, side, action, bOpenAll = false, children }: { aCases: readonly AlgCase[]; icon: (c: AlgCase) => ReactNode; /** Right of the name, e.g. "3 / 22". */ side: (aIn: AlgCase[]) => string; action?: (aIn: AlgCase[]) => ReactNode; bOpenAll?: boolean; children: (aIn: AlgCase[]) => ReactNode }) {
  const [sOpen, setOpen] = useState<string | null>(null);
  const mBySub = new Map<string, AlgCase[]>();
  for (const c of aCases) {
    const sSub = c.sSub ?? "";
    const aIn = mBySub.get(sSub);
    if (aIn) aIn.push(c);
    else mBySub.set(sSub, [c]);
  }
  return [...mBySub].map(([sSub, aIn]) => {
    const bOpen = bOpenAll || sOpen === sSub;
    return (
      <section key={sSub} className="flex flex-col gap-2" data-testid="alg-section">
        <div className="flex items-center gap-2">
          <button type="button" aria-expanded={bOpen} aria-label={sSub} disabled={bOpenAll} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl bg-surface px-3 text-left" onClick={() => setOpen(bOpen ? null : sSub)}>
            {icon(aIn[0] as AlgCase)}
            <b className="flex-1 text-[17px]">{sSub}</b>
            <span className="text-sm text-muted tabular-nums">{side(aIn)}</span>
            {!bOpenAll && <ChevronRightIcon width="16" height="16" className={`text-muted transition-transform ${bOpen ? "rotate-90" : ""}`} />}
          </button>
          {action?.(aIn)}
        </div>
        {bOpen && children(aIn)}
      </section>
    );
  });
}
