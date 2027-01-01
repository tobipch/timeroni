"use client";
import { useState } from "react";
import type { WeeklyEventState, WeeklyRankingRow } from "@/lib/weekly/protocol";

/* What the event page (Tools) and the end of an event in the normal timer both show. */

/** Own solves, the next one outlined. */
export function Attempts({ aAttempts, nAttempts, bNext }: { aAttempts: readonly string[]; nAttempts: number; bNext: boolean }) {
  return (
    <ol className="grid auto-cols-fr grid-flow-col gap-1.5" aria-label="Your solves" data-testid="wc-attempts">
      {Array.from({ length: nAttempts }, (_, i) => {
        const sText = aAttempts[i];
        return (
          <li
            key={i}
            className={`flex h-12 min-w-0 items-center justify-center rounded-xl bg-surface font-mono font-semibold shadow-sm ${nAttempts === 5 && (sText?.length ?? 0) > 6 ? "text-[12px]" : "text-[15px]"} ${bNext && i === aAttempts.length ? "outline-2 outline-accent" : ""}`}
          >
            {sText ?? <span className="text-muted">{i + 1}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** A tap on a person shows their single solves (user request). */
export function Ranking({ aRows, bAdmin, onRemove }: { aRows: readonly WeeklyRankingRow[]; bAdmin: boolean; onRemove: (row: WeeklyRankingRow) => void }) {
  const [nOpen, setOpen] = useState<number | null>(null);
  if (aRows.length === 0) return <p className="rounded-3xl bg-surface p-6 text-center text-muted shadow-sm">No results in the ranking yet.</p>;
  return (
    <ol className="rounded-3xl bg-surface px-4 py-1 shadow-sm" aria-label="Ranking" data-testid="wc-ranking">
      {aRows.map((row, i) => (
        <li key={i} className="border-b border-surface-2 last:border-0">
          <button type="button" className={`flex min-h-[46px] w-full items-center gap-3 text-left ${row.bMe ? "font-bold text-accent-text" : ""}`} aria-expanded={nOpen === i} onClick={() => setOpen(nOpen === i ? null : i)}>
            <span className={`w-7 shrink-0 text-right tabular-nums ${row.bMe ? "" : "text-muted"}`}>{row.nPlace}</span>
            <span className="min-w-0 flex-1 truncate">{row.sName}</span>
            <span className="shrink-0 font-mono">{row.sValue}</span>
          </button>
          {nOpen === i && (
            <div className="flex flex-col gap-2 pb-3 pl-10" data-testid="wc-solves">
              <p className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[15px]">
                {row.aAttempts.map((sText, n) => (
                  <span key={n}>{sText}</span>
                ))}
              </p>
              {(row.sWcaId || bAdmin) && (
                <p className="flex gap-5 text-sm font-semibold">
                  {row.sWcaId && (
                    <a href={`https://www.worldcubeassociation.org/persons/${row.sWcaId}`} target="_blank" rel="noreferrer" className="py-1 text-accent-text">
                      WCA profile
                    </a>
                  )}
                  {bAdmin && row.sUserId && (
                    <button type="button" className="py-1 text-holding" onClick={() => onRemove(row)}>
                      Remove
                    </button>
                  )}
                </p>
              )}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

export function Notice({ state }: { state: WeeklyEventState }) {
  if (state.status === "ok") return null;
  const bReview = state.status === "review";
  return (
    <div className="rounded-2xl bg-warn-8/20 px-4 py-3 text-[15px]" role="status" data-testid="wc-notice">
      <p className="font-bold">{bReview ? "Not in the ranking yet" : "Not in the ranking"}</p>
      <p>
        {!bReview
          ? "An admin has removed this result."
          : state.sOfficial
            ? `Your ${state.sValue ?? "result"} is much better than your official ${state.sOfficial}. An admin will check it.`
            : "This result is unusually fast. An admin will check it."}
      </p>
    </div>
  );
}
