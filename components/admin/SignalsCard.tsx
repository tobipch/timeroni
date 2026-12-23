import { isRising, type Counter, type SignalsStats } from "@/lib/signals/protocol";

/*
 * Problems of real visits (user request 2026-12-23): the last 7 days next to the week before. Red = new or
 * strongly rising (isRising); only for signals where more is worse.
 */

const nf = new Intl.NumberFormat("en-US");

const A_ROWS: { sCounter: Counter; sLabel: string; bBad: boolean }[] = [
  { sCounter: "visit", sLabel: "Visits", bBad: false },
  { sCounter: "save_failed", sLabel: "Saving failed", bBad: true },
  { sCounter: "scramble_failed", sLabel: "Scramble failed", bBad: true },
  { sCounter: "sync_failed", sLabel: "Sync failed", bBad: true },
  { sCounter: "misstart", sLabel: "Too fast? shown", bBad: true },
  { sCounter: "deleted_fast", sLabel: "Solve deleted within 10 s", bBad: true },
  { sCounter: "penalty_undone", sLabel: "Penalty taken back within 10 s", bBad: true },
  { sCounter: "switch_menu", sLabel: "Session switched: quick switch", bBad: false },
  { sCounter: "switch_list", sLabel: "Session switched: list", bBad: false },
  { sCounter: "first_10s", sLabel: "First solve within 10 s", bBad: false },
  { sCounter: "first_30s", sLabel: "First solve within 30 s", bBad: false },
  { sCounter: "first_60s", sLabel: "First solve within 60 s", bBad: false },
  { sCounter: "first_later", sLabel: "First solve later", bBad: false },
];

function Numbers({ n7, nBefore, bBad }: { n7: number; nBefore: number; bBad: boolean }) {
  const bAlert = bBad && isRising(n7, nBefore);
  return (
    <>
      <td className={`py-1 text-right align-top tabular-nums ${bAlert ? "font-bold text-holding" : ""}`} data-rising={bAlert ? "" : undefined}>
        {nf.format(n7)}
        {bAlert && <span className="sr-only"> (rising)</span>}
      </td>
      <td className="py-1 text-right align-top text-muted tabular-nums">{nf.format(nBefore)}</td>
    </>
  );
}

const HEAD = (
  <thead>
    <tr className="text-xs text-muted">
      <th className="py-1" />
      <th className="py-1 text-right font-normal">7 days</th>
      <th className="py-1 text-right font-normal">week before</th>
    </tr>
  </thead>
);

export function SignalsCard({ signals }: { signals: SignalsStats }) {
  const mCounts = new Map(signals.aCounts.map((c) => [c.sCounter, c]));
  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-surface p-4" aria-label="Problems" data-testid="admin-signals">
      <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">Problems</h2>
      {signals.aErrors.length === 0 ? (
        <p className="text-sm text-muted">No errors in the last two weeks.</p>
      ) : (
        <table className="w-full text-sm">
          <caption className="pb-1 text-left text-xs font-semibold tracking-wide text-muted uppercase">Errors</caption>
          {HEAD}
          <tbody>
            {signals.aErrors.map((error) => (
              <tr key={`${error.sArea}-${error.nCode}`} className="border-t border-surface-2" data-testid="admin-error">
                <td className="py-1 pr-2">
                  {error.sArea} #{String(error.nCode).padStart(4, "0")}
                  <span className="block text-xs text-muted">
                    since {error.sFirstVersion}; {error.aWhere.join(" / ")}
                  </span>
                </td>
                <Numbers n7={error.n7} nBefore={error.nBefore} bBad />
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <table className="w-full text-sm">
        <caption className="pb-1 text-left text-xs font-semibold tracking-wide text-muted uppercase">Counts</caption>
        {HEAD}
        <tbody>
          {A_ROWS.map(({ sCounter, sLabel, bBad }) => {
            const counts = mCounts.get(sCounter);
            return (
              <tr key={sCounter} className="border-t border-surface-2" data-testid={`admin-signal-${sCounter}`}>
                <td className="py-1 pr-2">{sLabel}</td>
                <Numbers n7={counts?.n7 ?? 0} nBefore={counts?.nBefore ?? 0} bBad={bBad} />
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-muted">Red: new this week, or at least doubled. The number of an error is also in the error log (Settings &gt; Help &amp; About Us) of the device where it happened. Anonymous.</p>
    </section>
  );
}
