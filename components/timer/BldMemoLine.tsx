"use client";
import { useState } from "react";
import { bldMemo, pairUp } from "@/lib/scramble/bldMemo";

/**
 * BLD helper (user-approved mock-up 4): the memo of the shown 3BLD scramble in Speffz letters (buffers
 * UF / UFR) under the scramble; "hide" folds it to one line. Hidden while solving with the rest.
 */
export function BldMemoLine({ sScramble }: { sScramble: string }) {
  const [bOpen, setOpen] = useState(true);
  const memo = bldMemo(sScramble);
  if (!memo) return null;
  return (
    <div className="mx-auto mt-3 w-[calc(100%-2rem)] max-w-md rounded-lg bg-surface-2 px-3 py-2 text-left" data-testid="bld-memo">
      <button type="button" className="flex w-full items-center justify-between text-xs text-muted" aria-expanded={bOpen} onClick={() => setOpen((b) => !b)}>
        <span>MEMO &middot; Speffz &middot; UF / UFR</span>
        <span>{bOpen ? "hide" : "show"}</span>
      </button>
      {bOpen && (
        <div className="mt-1 font-mono text-sm leading-snug select-text">
          <p>
            Edges <b className="tracking-wide" data-testid="bld-memo-edges">{pairUp(memo.aEdges) || "-"}</b>
          </p>
          <p>
            Corners <b className="tracking-wide" data-testid="bld-memo-corners">{pairUp(memo.aCorners) || "-"}</b>
            {memo.bParity && <span className="ml-2 text-holding">parity</span>}
          </p>
        </div>
      )}
    </div>
  );
}
