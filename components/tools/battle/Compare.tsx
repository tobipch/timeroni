"use client";
import type { CbRoomState } from "@/lib/battle/protocol";
import { N_CB_DNF, standings, teamStats, teamSum, winnersOf, type CbRound } from "@/lib/battle/rules";
import { getEvent, type EventId } from "@/lib/scramble/events";

/*
 * Everyone's times side by side in Cube Battle (user request, chosen from mock-ups 2026-12-24): on a computer one
 * big table right of the room (D2), on a phone in the place of the scramble while the others still solve (M1).
 */

export interface CompareProps {
  state: CbRoomState;
  /** The columns: who is in the room now, in the order of the tiles. */
  aPlayers: readonly { pid: string; name: string }[];
  format: (nMs: number) => string;
  formatAverage: (nMs: number | null) => string;
}

/** The big table shows at most this many rounds. */
const N_ROUNDS_SHOWN = 100;
/** While waiting on a phone: this many rounds, and only as long as the columns fit. */
const N_ROUNDS_WAITING = 3;
const N_COLUMNS_WAITING = 4;

const S_LINE = "border-t border-muted/20";
const S_TH = "pb-1 text-right text-xs font-medium text-muted";
/** Low phones: the waiting box fits three players without scrolling. */
const S_ROW = "py-1 [@media(max-height:700px)]:py-0.5";
const S_DASH = "\u2013";

const isTeam = (state: CbRoomState): boolean => state.mode === "team";

/** One row per round, one column per player (Together: and the sum); the winner's time stands out. */
function RoundRows({ aRounds, aPlayers, sEvent, bSum, format, sPad, bNarrow = false }: { aRounds: readonly CbRound[]; aPlayers: CompareProps["aPlayers"]; sEvent: string; bSum: boolean; format: CompareProps["format"]; sPad: string; bNarrow?: boolean }) {
  return aRounds.map((round) => {
    const bTogether = round.mode === "team";
    const aWinners = bTogether ? [] : winnersOf(round.entries);
    return (
      <tr key={round.n} className={S_LINE}>
        <th scope="row" className={`truncate text-left font-normal text-muted ${sPad}`}>
          <span className="font-mono">{round.n}</span>
          {round.event !== sEvent && !bNarrow && <span className="ml-1.5 text-xs">{getEvent(round.event as EventId).name}</span>}
        </th>
        {aPlayers.map((p) => {
          const entry = round.entries.find((e) => e.pid === p.pid);
          const bWon = aWinners.includes(p.pid);
          return (
            <td key={p.pid} className={`pl-2 text-right font-mono ${sPad} ${bWon ? "font-extrabold" : "text-muted"}`} data-winner={bWon || undefined}>
              {entry ? format(entry.ms) : S_DASH}
            </td>
          );
        })}
        {bSum && <td className={`pl-2 text-right font-mono font-extrabold ${sPad}`}>{bTogether ? format(teamSum(round.entries)) : S_DASH}</td>}
      </tr>
    );
  });
}

function PlayerHead({ aPlayers, bSum, sFirst, sName, bNarrow = false }: { aPlayers: CompareProps["aPlayers"]; bSum: boolean; sFirst: string; sName: string; bNarrow?: boolean }) {
  return (
    <thead>
      <tr>
        <th className={`text-left ${bNarrow ? "w-8" : "w-20"}`}>
          <span className="sr-only">{sFirst}</span>
        </th>
        {aPlayers.map((p) => (
          <th key={p.pid} scope="col" className={`truncate pb-1.5 pl-2 text-right font-bold ${sName}`}>
            {p.name}
          </th>
        ))}
        {bSum && (
          <th scope="col" className={`pb-1.5 pl-2 text-right font-bold ${sName}`}>
            Sum
          </th>
        )}
      </tr>
    </thead>
  );
}

/** Rounds with everyone's time, newest first; more players than fit scroll sideways. */
export function RoundsTable({ aRounds, aPlayers, state, format, bScroll = true, sTestId }: { aRounds: readonly CbRound[]; aPlayers: CompareProps["aPlayers"]; state: CbRoomState; format: CompareProps["format"]; bScroll?: boolean; sTestId: string }) {
  const bSum = isTeam(state);
  const nColumns = aPlayers.length + (bSum ? 1 : 0);
  // Four columns in the box of a phone: no room for the event's name, and a smaller type.
  const bNarrow = !bScroll && nColumns >= N_COLUMNS_WAITING;
  const table = (
    <table className={`w-full table-fixed ${bNarrow ? "text-[13px]" : "text-[15px]"}`} style={bScroll ? { minWidth: `${80 + nColumns * 76}px` } : undefined} data-testid={sTestId}>
      <PlayerHead aPlayers={aPlayers} bSum={bSum} sFirst="Round" sName="text-[13px]" bNarrow={bNarrow} />
      <tbody>
        <RoundRows aRounds={aRounds} aPlayers={aPlayers} sEvent={state.event} bSum={bSum} format={format} sPad={S_ROW} bNarrow={bNarrow} />
      </tbody>
    </table>
  );
  if (!bScroll) return table;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Rounds">
      {table}
    </div>
  );
}

/** Wins, ao5 and mean per player, best first; `bLast` adds the last round's time. */
export function StandingsTable({ state, aPlayers, format, formatAverage, bLast = false }: CompareProps & { bLast?: boolean }) {
  const bTeam = isTeam(state);
  const aTable = standings(state.rounds, aPlayers.map((p) => p.pid), state.event);
  const bAo5 = aTable.some((row) => row.nAo5 !== null);
  const last = state.rounds.at(-1);
  return (
    <table className={`w-full ${bLast ? "text-sm" : "text-[15px]"}`}>
      <thead>
        <tr>
          <th className={`${S_TH} !text-left`}>Player</th>
          {!bTeam && <th className={S_TH}>Wins</th>}
          {bLast && <th className={S_TH}>Last</th>}
          {bAo5 && <th className={S_TH}>Ao5</th>}
          <th className={S_TH}>Mean</th>
        </tr>
      </thead>
      <tbody>
        {aTable.map((row) => {
          const nLastMs = last?.entries.find((e) => e.pid === row.pid)?.ms;
          return (
            <tr key={row.pid} className={S_LINE}>
              <td className={`max-w-0 truncate text-left font-bold ${S_ROW}`} style={{ width: bLast ? "26%" : "40%" }}>
                {aPlayers.find((p) => p.pid === row.pid)?.name}
              </td>
              {!bTeam && <td className="text-right font-mono font-black text-accent-text">{row.nWins}</td>}
              {bLast && <td className="text-right font-mono">{nLastMs === undefined ? S_DASH : format(nLastMs)}</td>}
              {bAo5 && <td className="text-right font-mono">{formatAverage(row.nAo5)}</td>}
              <td className="text-right font-mono">{formatAverage(row.nMean)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Phone, own time sent: the last rounds and the standings; many players only the standings with their last time. */
export function WaitingCompare(props: CompareProps) {
  const { state, aPlayers, format } = props;
  if (state.rounds.length === 0) return null;
  const bRounds = aPlayers.length + (isTeam(state) ? 1 : 0) <= N_COLUMNS_WAITING;
  return (
    <div className="flex flex-col gap-2.5 [@media(max-height:700px)]:gap-1" data-testid="cb-waiting-compare">
      {bRounds && <RoundsTable aRounds={state.rounds.slice(-N_ROUNDS_WAITING).reverse()} aPlayers={aPlayers} state={state} format={format} bScroll={false} sTestId="cb-waiting-rounds" />}
      <StandingsTable {...props} bLast={!bRounds} />
    </div>
  );
}

/** The best (lowest or highest) of the values that exist, null without one. */
const bestOf = (aValues: readonly (number | null)[], pick: (...a: number[]) => number): number | null => {
  const aOk = aValues.filter((n): n is number => n !== null && Number.isFinite(n));
  return aOk.length > 0 ? pick(...aOk) : null;
};

/** Computer: statistics on top (the best of each row in the accent colour), every round below, a column per player. */
export function CompareTable({ state, aPlayers, format, formatAverage }: CompareProps) {
  const bTeam = isTeam(state);
  const aRows = standings(state.rounds, aPlayers.map((p) => p.pid), state.event);
  const aColumns = aPlayers.map((p) => {
    const row = aRows.find((r) => r.pid === p.pid);
    const aTimes = state.rounds.filter((r) => r.event === state.event).flatMap((r) => r.entries.filter((e) => e.pid === p.pid && e.ms !== N_CB_DNF).map((e) => e.ms));
    return { nWins: row?.nWins ?? 0, nAo5: row?.nAo5 ?? null, nMean: row?.nMean ?? null, nBest: bestOf(aTimes, Math.min) };
  });
  const team = teamStats(state.rounds, aPlayers.map((p) => p.pid), state.event);
  const single = (n: number | null) => (n === null ? "-" : format(n));
  const aStats = [
    ...(bTeam ? [] : [{ sLabel: "Wins", aValues: aColumns.map((c) => c.nWins), best: Math.max, text: String, sSum: "" }]),
    { sLabel: "Ao5", aValues: aColumns.map((c) => c.nAo5), best: Math.min, text: formatAverage, sSum: formatAverage(team.nAo5) },
    { sLabel: "Mean", aValues: aColumns.map((c) => c.nMean), best: Math.min, text: formatAverage, sSum: formatAverage(team.nMean) },
    { sLabel: "Best", aValues: aColumns.map((c) => c.nBest), best: Math.min, text: single, sSum: single(team.nBest) },
  ] satisfies { sLabel: string; aValues: (number | null)[]; best: (...a: number[]) => number; text: (n: never) => string; sSum: string }[];
  const nColumns = aPlayers.length + (bTeam ? 1 : 0);
  const [sText, sName, nWidth] = nColumns <= 4 ? ["text-[17px]", "text-[19px]", 88] : nColumns <= 6 ? ["text-[15px]", "text-[15px]", 72] : ["text-[13px]", "text-[13px]", 62];
  const sPad = nColumns <= 4 ? "py-1.5" : "py-1";
  return (
    <aside
      className="sticky top-3 hidden max-h-[calc(100dvh-28px)] min-w-0 flex-1 self-start overflow-auto rounded-[26px] bg-surface px-6 py-5 shadow-sm min-[1100px]:block"
      style={{ maxWidth: 620 }}
      aria-label="Compare times"
      tabIndex={0}
      data-testid="cb-compare"
    >
      <table className={`w-full table-fixed ${sText}`} style={{ minWidth: 80 + nColumns * nWidth }}>
        <PlayerHead aPlayers={aPlayers} bSum={bTeam} sFirst="Statistic or round" sName={sName} />
        <tbody>
          {aStats.map(({ sLabel, aValues, best, text, sSum }) => {
            // Nobody stands out alone, or before the first win.
            const nTop = aPlayers.length > 1 ? bestOf(aValues, best) : null;
            return (
              <tr key={sLabel} className={S_LINE}>
                <th scope="row" className={`text-left font-normal text-muted ${sPad}`}>
                  {sLabel}
                </th>
                {aValues.map((n, i) => (
                  <td key={aPlayers[i]?.pid} className={`pl-2 text-right font-mono ${sPad} ${n !== null && n === nTop && n > 0 ? "font-extrabold text-accent-text" : ""}`}>
                    {(text as (n: number | null) => string)(n)}
                  </td>
                ))}
                {bTeam && <td className={`pl-2 text-right font-mono font-extrabold ${sPad}`}>{sSum}</td>}
              </tr>
            );
          })}
        </tbody>
        <tbody data-testid="cb-compare-rounds">
          <tr aria-hidden="true">
            <td className="h-4" />
          </tr>
          <RoundRows aRounds={state.rounds.slice(-N_ROUNDS_SHOWN).reverse()} aPlayers={aPlayers} sEvent={state.event} bSum={bTeam} format={format} sPad={sPad} />
        </tbody>
      </table>
      {state.rounds.length === 0 && <p className="pt-1 text-[15px] text-muted">Every round shows here once all players are done.</p>}
    </aside>
  );
}
