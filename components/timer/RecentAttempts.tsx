"use client";
import { useState } from "react";
import type { Solve } from "@/lib/db/schema";
import { effectiveMs } from "@/lib/stats/average";
import { usePrecision } from "@/lib/settings/settings";
import { formatMs, formatResult } from "@/lib/timer/time";

const N_ATTEMPTS = 12;

const M_COLOUR = { none: "bg-ready", plus2: "bg-warn-12", dnf: "bg-holding" } as const;

/** Bar height in % of the chart: the fastest success 30 %, the slowest 100 %, DNFs full height. */
function barHeight(solve: Solve, nMin: number, nMax: number): number {
  if (solve.penalty === "dnf") return 100;
  return nMax === nMin ? 70 : 30 + (70 * (effectiveMs(solve) - nMin)) / (nMax - nMin);
}

/**
 * The last 12 attempts (user request, mainly for BLD accuracy): a thin segmented strip above the bottom
 * cards (green = success, orange = +2, red = DNF, newest right, empty slots grey). A tap opens a card
 * above it with the success count, one bar per attempt (height = time) and the best / slowest success;
 * a tap on a bar shows its time, a tap elsewhere on the card closes it. The card floats over the free
 * space, so the time never moves.
 */
export function RecentAttempts({ solves }: { solves: readonly Solve[] }) {
  const nDp = usePrecision();
  const [bOpen, setOpen] = useState(false);
  const [sSelectedId, setSelectedId] = useState<string | null>(null);
  const aRecent = solves.slice(0, N_ATTEMPTS).reverse();
  const nSuccess = aRecent.filter((s) => s.penalty !== "dnf").length;
  const aSlots = [...Array.from({ length: N_ATTEMPTS - aRecent.length }, () => null), ...aRecent];
  const aTimes = aRecent.filter((s) => s.penalty !== "dnf").map(effectiveMs);
  const nMin = aTimes.length > 0 ? Math.min(...aTimes) : 0;
  const nMax = aTimes.length > 0 ? Math.max(...aTimes) : 0;
  const sLabel = aRecent.length === 0 ? "No attempts yet" : `Last ${aRecent.length} attempts: ${nSuccess} successful`;
  const close = () => {
    setOpen(false);
    setSelectedId(null);
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`${sLabel}. Show details`}
        aria-expanded={bOpen}
        // 6 px strip, 26 px touch target (the negative margin keeps the layout at 6 px).
        className="pointer-events-auto -my-2.5 flex h-[26px] w-full items-center [-webkit-tap-highlight-color:transparent]"
        onClick={() => (bOpen ? close() : setOpen(true))}
      >
        <span className={`flex h-1.5 w-full gap-1 ${bOpen ? "invisible" : ""}`} data-testid="recent-attempts">
          {aSlots.map((solve, i) => (
            <span key={solve?.id ?? `empty-${i}`} className={`h-full flex-1 rounded-full ${solve ? M_COLOUR[solve.penalty] : "bg-surface"}`} data-penalty={solve?.penalty} />
          ))}
        </span>
      </button>
      {bOpen && (
        <div
          role="group"
          aria-label="Last attempts"
          className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 rounded-[14px] bg-surface px-3 pt-3 pb-2.5 shadow-lg"
          data-testid="recent-attempts-card"
          onClick={close}
        >
          <div className="mb-2.5 flex items-baseline justify-between font-mono text-[13px] text-muted">
            <span>
              <b className="text-[17px] font-semibold text-fg">
                {nSuccess}/{aRecent.length}
              </b>
              {aRecent.length > 0 && <span className="ml-2">{((nSuccess / aRecent.length) * 100).toFixed(2)}%</span>}
            </span>
            <span>last {N_ATTEMPTS}</span>
          </div>
          <div className="flex h-[110px] items-end gap-1 border-b border-surface-2">
            {aSlots.map((solve, i) =>
              solve ? (
                <button
                  type="button"
                  key={solve.id}
                  aria-label={formatResult(solve.timeMs, solve.penalty, nDp)}
                  aria-pressed={sSelectedId === solve.id}
                  className={`relative flex-1 rounded-t-[4px] rounded-b-[2px] ${M_COLOUR[solve.penalty]} ${solve.penalty === "dnf" ? "opacity-55" : ""} ${
                    sSelectedId === solve.id ? "z-10 outline-2 outline-offset-1 outline-fg" : ""
                  }`}
                  style={{ height: `${barHeight(solve, nMin, nMax)}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(sSelectedId === solve.id ? null : solve.id);
                  }}
                >
                  {sSelectedId === solve.id && (
                    <span className="absolute bottom-[calc(100%+6px)] left-1/2 z-20 -translate-x-1/2 rounded-md bg-fg px-1.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap text-bg" data-testid="recent-attempt-time">
                      {solve.penalty === "dnf" ? `DNF (${formatMs(solve.timeMs, nDp)})` : formatResult(solve.timeMs, solve.penalty, nDp)}
                    </span>
                  )}
                </button>
              ) : (
                <span key={`empty-${i}`} className="flex-1" />
              ),
            )}
          </div>
          <div className="mt-2 flex justify-between font-mono text-xs text-muted">
            <span>best {aTimes.length > 0 ? formatMs(nMin, nDp) : "-"}</span>
            <span>worst {aTimes.length > 0 ? formatMs(nMax, nDp) : "-"}</span>
          </div>
        </div>
      )}
    </div>
  );
}
