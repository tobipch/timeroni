import { deviation, type PastRound } from "@/lib/play/game";
import { raceNumbers, type PastRace } from "@/lib/play/raceLog";
import { formatDeviation } from "@/lib/play/texts";
import { formatAverageMs, formatMs, formatResult, type TimePrecision } from "@/lib/timer/time";

const S_CELL = "min-w-[84px] px-1.5 text-right";

/**
 * Every round of a race: a column per person, the winner of a round stands out. In a fair race the small number says how
 * far the time was from the own mean, as that decided it. Scrolls inside its box; the names and round numbers stay,
 * so they need the colour of what is behind the table (`sBg`).
 */
export function RaceResults({ race, nDp, sBg = "bg-bg" }: { race: PastRace; nDp: TimePrecision; sBg?: string }) {
  const { aRounds, sMe } = race;
  // The own column first, so it is there without scrolling; the others by place.
  const players = [...race.players].sort((a, b) => Number(b.pid === sMe) - Number(a.pid === sMe));
  const sSide = `sticky left-0 ${sBg} pr-3 text-left text-sm font-normal text-muted`;
  const aNumbers = players.map((p) => raceNumbers(aRounds, p.pid));
  const bDnf = aRounds.some((r) => Object.values(r.res).some((x) => x.pen === "dnf"));
  const cell = (round: PastRound, i: number) => {
    const player = players[i];
    const result = player && round.res[player.pid];
    if (!player || !result) return <span className="text-muted">-</span>;
    const bWon = round.aHit.includes(player.pid);
    const nDeviation = race.fair === "real" ? null : deviation(player, result);
    return (
      <>
        <span className={bWon ? "font-bold text-accent-text" : ""}>
          {formatResult(result.ms, result.pen, nDp)}
          {bWon && <span className="sr-only"> wins the round</span>}
        </span>
        {nDeviation !== null && <small className="block text-[12px] leading-tight text-muted">{formatDeviation(nDeviation)}</small>}
      </>
    );
  };
  const summary = (sLabel: string, text: (i: number) => string) => (
    <tr>
      <th scope="row" className={sSide}>
        {sLabel}
      </th>
      {players.map((p, i) => (
        <td key={p.pid} className={`${S_CELL} h-9 font-mono`}>
          {text(i)}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="relative max-h-full min-h-0 overflow-auto overscroll-contain" tabIndex={0} role="region" aria-label="Results" data-testid="race-results">
      <table className="w-full border-separate border-spacing-0 [&_td]:border-t [&_td]:border-muted/20 [&_tbody_th]:border-t [&_tbody_th]:border-muted/20">
        <thead>
          <tr>
            <th scope="col" className={`${sSide} top-0 z-20`}>
              <span className="sr-only">Round</span>
            </th>
            {players.map((p) => (
              <th key={p.pid} scope="col" className={`${S_CELL} sticky top-0 z-10 ${sBg} pb-1.5 font-semibold`}>
                <span className="ml-auto block max-w-[110px] truncate">{p.pid === sMe ? "You" : p.name}</span>
                <span className={`block font-mono text-[22px] leading-tight ${p.pid === race.winner ? "text-accent-text" : ""}`}>
                  {p.nPoints}
                  <span className="sr-only"> {p.nPoints === 1 ? "point" : "points"}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {aRounds.map((round) => (
            <tr key={round.nRound}>
              <th scope="row" className={sSide}>
                {round.nRound}
              </th>
              {players.map((p, i) => (
                <td key={p.pid} className={`${S_CELL} h-10 font-mono`}>
                  {cell(round, i)}
                </td>
              ))}
            </tr>
          ))}
          {aRounds.length > 1 && summary("Mean", (i) => (aNumbers[i] ? formatAverageMs(aNumbers[i].nMean, nDp) : "-"))}
          {aRounds.length > 1 && summary("Best", (i) => (aNumbers[i] ? formatMs(aNumbers[i].nBest, nDp) : "-"))}
        </tbody>
      </table>
      {bDnf && aRounds.length > 1 && <p className="pt-1.5 text-sm text-muted">The mean leaves DNFs out.</p>}
    </div>
  );
}
