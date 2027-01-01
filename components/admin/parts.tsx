import type { ReactNode } from "react";

/** One block of the admin page. */
export function Panel({ sTitle, aside, sTestId, sClassName = "", children }: { sTitle: string; aside?: ReactNode; sTestId?: string; sClassName?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl bg-surface p-4 ${sClassName}`} aria-label={sTitle} data-testid={sTestId}>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{sTitle}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Details that are rarely needed: closed, with what is inside as the title. */
export function Fold({ sTitle, sTestId, children }: { sTitle: string; sTestId?: string; children: ReactNode }) {
  return (
    <details className="border-t border-surface-2" data-testid={sTestId}>
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-accent-text">{sTitle}</summary>
      <div className="pb-2">{children}</div>
    </details>
  );
}

/** Column titles of a table; the first column (row names) has none. */
export function ColumnHead({ aTitles }: { aTitles: readonly string[] }) {
  return (
    <thead>
      <tr className="text-xs text-muted">
        <td />
        {aTitles.map((s) => (
          <th key={s} scope="col" className="w-20 py-1 pl-2 text-right font-normal whitespace-nowrap">
            {s}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** Name on the left, value on the right. */
export function Row({ sName, sTestId, children }: { sName: string; sTestId?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-surface-2 py-2 text-sm first:border-t-0" data-testid={sTestId}>
      <dt>{sName}</dt>
      <dd className="text-right font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
