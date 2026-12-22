"use client";
import { useState, type PointerEvent } from "react";
import { countTicks } from "@/lib/admin/stats";

const N_DAY_MS = 86_400_000;
const N_WIDTH = 1000;
const N_HEIGHT = 200;

const nf = new Intl.NumberFormat("en-US");
const nfAxis = new Intl.NumberFormat("en-US", { notation: "compact" });
const df = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

interface Props {
  sTitle: string;
  sTestId: string;
  /** First day (UTC midnight); one running total per day in aTotals, the last one is today. */
  nStart: number;
  aTotals: readonly number[];
  sNote?: string;
}

/** Running total per day as a line; pointing at the chart shows that day's total and what it added. */
export function CountTrend({ sTitle, sTestId, nStart, aTotals, sNote }: Props) {
  const [nSelected, setSelected] = useState<number | null>(null);
  const nLast = aTotals.length - 1;
  const nTotal = aTotals[nLast] ?? 0;
  const aTicks = countTicks(nTotal);
  const nHigh = aTicks[aTicks.length - 1] as number;
  const xShare = (i: number) => (nLast < 1 ? 1 : i / nLast);
  const yShare = (n: number) => 1 - n / nHigh;
  const day = (i: number) => df.format(nStart + i * N_DAY_MS);
  const sLine = aTotals.map((n, i) => `${i === 0 ? "M" : "L"}${(xShare(i) * N_WIDTH).toFixed(1)} ${(yShare(n) * N_HEIGHT).toFixed(1)}`).join("");
  const nMark = nSelected ?? nLast;
  const nMarkTotal = aTotals[nMark] ?? 0;

  const select = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setSelected(Math.min(nLast, Math.max(0, Math.round(((event.clientX - rect.left) / rect.width) * nLast))));
  };

  return (
    <section className="rounded-2xl bg-surface p-4" aria-label={sTitle} data-testid={sTestId}>
      <div className="mb-4 flex items-baseline justify-between gap-x-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">{sTitle}</h2>
        <p role="status" className="text-sm font-semibold tabular-nums">
          {nSelected === null ? nf.format(nTotal) : `${nf.format(nMarkTotal)} (+${nf.format(nMarkTotal - (aTotals[nMark - 1] ?? 0))})`}
        </p>
      </div>
      <div className="flex h-36 gap-2">
        <div className="relative w-9 shrink-0 text-xs text-muted tabular-nums" aria-hidden="true">
          {aTicks.map((n) => (
            <span key={n} className="absolute right-0 -translate-y-1/2" style={{ top: `${yShare(n) * 100}%` }}>
              {nfAxis.format(n)}
            </span>
          ))}
        </div>
        <div
          className="relative mr-1 min-w-0 flex-1 touch-pan-y"
          role="img"
          aria-label={`${sTitle}: ${nf.format(aTotals[0] ?? 0)} on ${day(0)}, ${nf.format(nTotal)} today`}
          onPointerDown={select}
          onPointerMove={select}
          onPointerLeave={() => setSelected(null)}
        >
          <svg viewBox={`0 0 ${N_WIDTH} ${N_HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
            {aTicks.map((n) => (
              <line key={n} x1="0" x2={N_WIDTH} y1={yShare(n) * N_HEIGHT} y2={yShare(n) * N_HEIGHT} stroke="var(--color-indent-0)" vectorEffect="non-scaling-stroke" />
            ))}
            {nSelected !== null && <line x1={xShare(nMark) * N_WIDTH} x2={xShare(nMark) * N_WIDTH} y1="0" y2={N_HEIGHT} stroke="var(--color-muted)" vectorEffect="non-scaling-stroke" />}
            <path d={sLine} fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="absolute h-2.5 w-2.5 -translate-1/2 rounded-full bg-accent ring-2 ring-surface" style={{ left: `${xShare(nMark) * 100}%`, top: `${yShare(nMarkTotal) * 100}%` }} />
        </div>
      </div>
      <div className="mt-2 mr-1 ml-11 flex justify-between text-xs text-muted">
        <span>{day(0)}</span>
        <span className={nSelected === null ? undefined : "font-semibold text-fg"}>{nSelected === null ? "Today" : day(nMark)}</span>
      </div>
      {sNote && <p className="mt-2 text-xs text-muted">{sNote}</p>}
    </section>
  );
}
