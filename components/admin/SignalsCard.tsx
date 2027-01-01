import { isRising, type Counter, type SignalsStats } from "@/lib/signals/protocol";
import { knownError } from "@/lib/signals/known";
import { ColumnHead, Fold, Panel } from "./parts";

/*
 * Problems of real visits (user request 2026-12-23): the last 7 days next to the week before. Red = new or
 * strongly rising (isRising); only for signals where more is worse.
 */

const nf = new Intl.NumberFormat("en-US");

const A_FRICTION: readonly (readonly [Counter, string])[] = [
  ["save_failed", "Saving failed"],
  ["scramble_failed", "Scramble failed"],
  ["sync_failed", "Sync failed"],
  ["misstart", "Too fast? shown"],
  ["deleted_fast", "Solve deleted within 10 s"],
  ["penalty_undone", "Penalty taken back within 10 s"],
];

type Weeks = { n7: number; nBefore: number };
type SignalError = SignalsStats["aErrors"][number];
const rises = ({ n7, nBefore }: Weeks) => isRising(n7, nBefore);

function countsOf(signals: SignalsStats, aRows: readonly (readonly [Counter, string])[]) {
  const mCounts = new Map(signals.aCounts.map((c) => [c.sCounter, c]));
  return aRows.map(([sCounter, sLabel]) => ({ sCounter, sLabel, n7: mCounts.get(sCounter)?.n7 ?? 0, nBefore: mCounts.get(sCounter)?.nBefore ?? 0 }));
}

/** How many errors and signs of friction are new or strongly rising (number on the Problems tab). */
export function countRising(signals: SignalsStats): number {
  return [...signals.aErrors, ...countsOf(signals, A_FRICTION)].filter(rises).length;
}

function Numbers({ n7, nBefore, bAlert }: Weeks & { bAlert: boolean }) {
  return (
    <>
      <td className={`py-1.5 pl-2 text-right align-top tabular-nums ${bAlert ? "font-bold text-holding" : ""}`} data-rising={bAlert ? "" : undefined}>
        {nf.format(n7)}
        {bAlert && <span className="sr-only"> (rising)</span>}
      </td>
      <td className="py-1.5 pl-2 text-right align-top text-muted tabular-nums">{nf.format(nBefore)}</td>
    </>
  );
}

const HEAD = <ColumnHead aTitles={["7 days", "week before"]} />;

/** Counters with the last two weeks; bBad marks the ones that rise. */
export function SignalTable({ signals, aRows, bBad = false }: { signals: SignalsStats; aRows: readonly (readonly [Counter, string])[]; bBad?: boolean }) {
  return (
    <table className="w-full text-sm">
      {HEAD}
      <tbody>
        {countsOf(signals, aRows).map((row) => (
          <tr key={row.sCounter} className="border-t border-surface-2" data-testid={`admin-signal-${row.sCounter}`}>
            <th scope="row" className="py-1.5 text-left font-normal">
              {row.sLabel}
            </th>
            <Numbers n7={row.n7} nBefore={row.nBefore} bAlert={bBad && rises(row)} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ErrorTable({ aErrors }: { aErrors: readonly SignalError[] }) {
  return (
    <table className="w-full text-sm">
      {HEAD}
      <tbody>
        {aErrors.map((error) => (
          <tr key={`${error.sArea}-${error.nCode}`} className="border-t border-surface-2" data-testid="admin-error">
            <th scope="row" className="py-1.5 text-left font-normal">
              {error.sArea} #{String(error.nCode).padStart(4, "0")}
              {knownError(error.nCode) && <span className="block">{knownError(error.nCode)}</span>}
              <span className="block text-xs text-muted">
                since {error.sFirstVersion}; {error.aWhere.join(" / ")}
              </span>
              {error.sPlace && <span className="block text-xs break-all text-muted">{error.sPlace}</span>}
            </th>
            <Numbers n7={error.n7} nBefore={error.nBefore} bAlert={rises(error)} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Problems tab: errors that need a look first, the known ones folded; then the signs of friction. */
export function SignalsCard({ signals }: { signals: SignalsStats }) {
  const aRising = signals.aErrors.filter(rises);
  const aOther = signals.aErrors.filter((error) => !rises(error));
  return (
    <>
      <Panel sTitle="Errors" sTestId="admin-errors">
        {aRising.length > 0 ? <ErrorTable aErrors={aRising} /> : <p className="pb-2 text-sm text-muted">{aOther.length > 0 ? "No new or rising errors." : "No errors in the last two weeks."}</p>}
        {aOther.length > 0 && (
          <Fold sTitle={`Other errors (${aOther.length})`}>
            <ErrorTable aErrors={aOther} />
          </Fold>
        )}
        <p className="mt-2 text-xs text-muted">The same number is in the error log of the device (Settings &gt; Help &amp; About Us).</p>
      </Panel>
      <Panel sTitle="Friction" sTestId="admin-friction">
        <SignalTable signals={signals} aRows={A_FRICTION} bBad />
        <p className="mt-2 text-xs text-muted">Red: new this week, or at least doubled.</p>
      </Panel>
    </>
  );
}
