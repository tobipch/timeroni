"use client";
import { fitFontSize } from "@/components/fitText";
import { StatsBlock, S_GRADIENT_TEXT } from "./StatsBlock";

export interface StatRow {
  sId: string;
  sLabel: string;
  sValue: string | null;
  /** Small grey text instead of the "-" when there is no value ("88 to go"). */
  sHint?: string | null;
  /** CURRENT only: the value is the session's best (shown in the gradient). */
  bPb?: boolean;
  onOpen?: () => void;
}

/**
 * BEST and CURRENT side by side (user choice "C2", 2026-12-21): the same rows in both cards, all values
 * the same size, no differences written out; a current value that is the best is highlighted. Rows that
 * have no best (mean, success) come last, so the rows of both cards stay level.
 */
export function StatsCards({ aBest, aCurrent }: { aBest: StatRow[]; aCurrent: StatRow[] }) {
  return (
    <div className="grid grid-cols-2 gap-2.5" data-testid="stats-cards">
      <StatsBlock sTitle="BEST" bColoured sTestId="best-card">
        <Rows aRows={aBest} sPrefix="best" bColoured />
      </StatsBlock>
      <StatsBlock sTitle="CURRENT" bTappable sTestId="current-card">
        <Rows aRows={aCurrent} sPrefix="current" bColoured={false} />
      </StatsBlock>
    </div>
  );
}

function Rows({ aRows, sPrefix, bColoured }: { aRows: StatRow[]; sPrefix: string; bColoured: boolean }) {
  return (
    <div className="mt-0.5 flex flex-col">
      {aRows.map((row) => {
        const value =
          row.sValue === null ? (
            <span className={`${row.sHint ? "text-xs leading-[27px] whitespace-nowrap tabular-nums" : "text-base font-medium"} ${bColoured ? "text-white/60" : "text-muted"}`} data-testid={`${sPrefix}-${row.sId}`}>
              {row.sHint ?? "-"}
            </span>
          ) : (
            <span
              className={`font-mono font-bold whitespace-nowrap tabular-nums ${row.bPb ? S_GRADIENT_TEXT : ""}`}
              style={{ fontSize: fitFontSize(row.sValue, 18, 62) }}
              data-testid={`${sPrefix}-${row.sId}`}
              data-pb={row.bPb ? "true" : undefined}
            >
              {row.sValue}
            </span>
          );
        const sClass = "flex h-[27px] w-full items-baseline justify-between gap-2 text-left";
        const label = <span className={`text-[12px] font-medium ${bColoured ? "text-white/90" : "text-muted"}`}>{row.sLabel}</span>;
        return row.onOpen && row.sValue !== null ? (
          <button key={row.sId} type="button" className={`${sClass} press-give`} onClick={row.onOpen} data-testid={`${sPrefix}-${row.sId}-row`}>
            {label}
            {value}
          </button>
        ) : (
          <div key={row.sId} className={sClass}>
            {label}
            {value}
          </div>
        );
      })}
    </div>
  );
}
