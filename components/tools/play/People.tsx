"use client";
import { useState } from "react";
import type { PgMember, PersonSolve } from "@/lib/play/protocol";
import { resultMs } from "@/lib/play/game";
import { eventName } from "@/lib/play/texts";
import { lastAverage } from "@/lib/stats/rolling";
import { DNF } from "@/lib/stats/average";
import { formatAverageMs, formatMs, formatResult, type TimePrecision } from "@/lib/timer/time";
import { Clock, S_BIG_BUTTON } from "./parts";

/** The last times as bars, tall = slow; a PB is yellow, a DNF an outline. */
function Bars({ log }: { log: readonly PersonSolve[] }) {
  const aShown = log.slice(-10);
  const aFinite = aShown.map(resultMs).filter(Number.isFinite);
  const nLow = Math.min(...aFinite) * 0.985;
  const nSpan = Math.max(...aFinite) - nLow || 1;
  return (
    <svg viewBox="0 0 70 24" width="70" height="24" aria-hidden="true">
      {aShown.map((s, i) => {
        const nMs = resultMs(s);
        const bOk = Number.isFinite(nMs);
        const nHeight = bOk ? 5 + ((nMs - nLow) / nSpan) * 18 : 23;
        const sFill = !bOk ? "fill-none stroke-muted/50" : s.bPb ? "fill-pb-step" : i === aShown.length - 1 ? "fill-fg" : "fill-muted/50";
        return <rect key={s.id} x={(10 - aShown.length + i) * 7 + 0.5} y={24 - nHeight} width="5" height={nHeight} rx="1.2" className={sFill} />;
      })}
    </svg>
  );
}

export function RunningTime({ nSince, isBusy, sClassName = "" }: { nSince: number; isBusy: () => boolean; sClassName?: string }) {
  return <Clock sClassName={`font-mono tabular-nums text-accent-text ${sClassName}`} isBusy={isBusy} text={(nNow) => (Math.max(0, nNow - nSince) / 1000).toFixed(1)} />;
}

interface ListProps {
  aOthers: readonly PgMember[];
  aRacing: ReadonlySet<string>;
  nClockMs: number;
  nDp: TimePrecision;
  isBusy: () => boolean;
  onPick: (sPid: string) => void;
}

/** Who is here and what they solve right now. */
export function PeopleList({ aOthers, aRacing, nClockMs, nDp, isBusy, onPick }: ListProps) {
  if (aOthers.length === 0) return <p className="border-y border-muted/20 py-4 text-[15px] text-muted">Nobody else is here yet. Invite friends with the code or a link.</p>;
  return (
    <ul className="max-h-full overflow-y-auto overscroll-contain border-y border-muted/20" data-testid="play-people">
      {aOthers.map((m) => {
        const last = m.log.at(-1);
        return (
          <li key={m.pid} className="border-t border-muted/20 first:border-t-0">
            <button type="button" className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_70px_86px] items-center gap-2.5 py-0.5 text-left" onClick={() => onPick(m.pid)}>
              <span className="truncate">
                <b className="font-semibold">{m.name}</b> <span className="ml-1 text-sm text-muted">{m.event ? eventName(m.event) : ""}</span>
              </span>
              <span>{m.event && !aRacing.has(m.pid) && m.log.length > 0 && <Bars log={m.log} />}</span>
              <span className="text-right text-sm whitespace-nowrap text-muted">
                {aRacing.has(m.pid) ? (
                  "in a race"
                ) : !m.event ? (
                  "here"
                ) : m.nStartedAt !== null ? (
                  <RunningTime nSince={m.nStartedAt + nClockMs} isBusy={isBusy} sClassName="text-[19px]" />
                ) : last ? (
                  <span className="font-mono text-[19px] text-fg">{formatResult(last.ms, last.pen, nDp)}</span>
                ) : (
                  "scrambles"
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

interface WhoProps {
  person: PgMember;
  nDp: TimePrecision;
  bCanChallenge: boolean;
  /** Name of the event a session is needed for to try the scramble; null = the open one fits. */
  sTryIn: string | null;
  onChallenge: () => void;
  onTry: () => void;
  onRemove: () => void;
}

/** One person: the bests, the last solves, a challenge and the scramble of the newest solve. */
export function WhoSheet({ person, nDp, bCanChallenge, sTryIn, onChallenge, onTry, onRemove }: WhoProps) {
  const [bAsked, setAsked] = useState(false);
  const aValues = person.log.map(resultMs);
  const average = (n: number) => {
    const nValue = lastAverage(aValues, n);
    return nValue === null ? "-" : nValue === DNF ? "DNF" : formatAverageMs(nValue, nDp);
  };
  const last = person.log.at(-1);
  return (
    <div className="flex flex-col gap-3.5" data-testid="play-who">
      {person.event ? (
        <>
          <dl className="grid grid-cols-3">
            {(
              [
                ["PB", person.best === null ? "-" : formatMs(person.best, nDp)],
                ["ao5 now", average(5)],
                ["ao12 now", average(12)],
              ] as const
            ).map(([sLabel, sValue]) => (
              <div key={sLabel} className="border-l border-muted/20 pl-3 first:border-l-0 first:pl-0">
                <dt className="text-[13px] text-muted">{sLabel}</dt>
                <dd className="font-mono text-[21px] font-semibold">{sValue}</dd>
              </div>
            ))}
          </dl>
          {last && (
            <div>
              <p className="text-sm text-muted">Last solves</p>
              <p className="flex flex-wrap gap-x-3.5 font-mono text-[17px]">
                {person.log
                  .slice(-6)
                  .reverse()
                  .map((s) => (
                    <span key={s.id} className={s.bPb ? "text-pb-text" : ""}>
                      {formatResult(s.ms, s.pen, nDp)}
                    </span>
                  ))}
              </p>
            </div>
          )}
          {last && person.sScramble && (
            <div>
              <p className="mb-1 text-sm text-muted">Scramble of the {formatResult(last.ms, last.pen, nDp)}</p>
              <p className="max-h-40 overflow-y-auto rounded-xl bg-surface-2 p-3 font-mono text-[15px] whitespace-pre-line">{person.sScramble}</p>
            </div>
          )}
          {!last && <p className="text-muted">No solve in {eventName(person.event)} here yet.</p>}
        </>
      ) : (
        <p className="text-muted">{person.name} is only hanging out.</p>
      )}
      <button type="button" className={S_BIG_BUTTON} disabled={!bCanChallenge} onClick={onChallenge}>
        {bCanChallenge ? `Challenge ${person.name}` : "A race is running"}
      </button>
      {last && person.sScramble && (
        <button type="button" className="min-h-[50px] w-full rounded-[13px] bg-surface-2 text-[17px] font-semibold disabled:text-muted" disabled={sTryIn !== null} onClick={onTry}>
          {sTryIn ? `To try the scramble, open ${sTryIn}` : "Try this scramble"}
        </button>
      )}
      {/* Second tap: a wrong one must not throw a friend out. */}
      <button type="button" className="-mt-1 min-h-11 text-[15px] text-muted" onClick={() => (bAsked ? onRemove() : setAsked(true))}>
        {bAsked ? `Really remove ${person.name}?` : "Remove from the room"}
      </button>
    </div>
  );
}
