"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { CloseIcon } from "@/components/Icons";
import { launchConfetti } from "@/lib/platform/confetti";
import { triggerHaptic } from "@/lib/platform/haptics";
import { generateScramble } from "@/lib/scramble/cubing";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { getScrambleType, scrambleKey } from "@/lib/scramble/scrambleTypes";
import { formatStat } from "@/lib/stats/format";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import type { SolveResult } from "@/lib/timer/machine";
import { formatMs, formatResult } from "@/lib/timer/time";
import { playerStats, roundOutcome, score, sessionWinner, type RoundOutcome, type VersusResult, type VersusSession } from "@/lib/versus/model";
import { getVersusState, setRoundResult, startRound } from "@/lib/versus/store";
import { useToolTimer } from "@/components/tools/useToolTimer";

/** How long a decided round is celebrated before the next scramble shows. */
const N_CELEBRATE_MS = 2200;

/** Own crown (no emoji / font glyph: iOS draws those differently), gold gradient. */
function Crown({ nSize }: { nSize: number }) {
  return (
    <svg aria-hidden="true" width={nSize} height={nSize} viewBox="0 0 24 24" className="versus-crown shrink-0">
      <defs>
        <linearGradient id="versus-crown-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="1" stopColor="#f5a400" />
        </linearGradient>
      </defs>
      <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5L3 8z" fill="url(#versus-crown-gold)" stroke="#b37400" strokeWidth="0.8" strokeLinejoin="round" />
      <rect x="5" y="19" width="14" height="2" rx="0.8" fill="url(#versus-crown-gold)" />
    </svg>
  );
}

const N_MIN_SCRAMBLE_PX = 8;

/**
 * The scramble gets the room its half leaves (user-facing bug: 5x5 to 7x7 and Megaminx lost their last lines on a
 * phone): the text shrinks until all of it is there.
 */
function FittedScramble({ sScramble, sTestId }: { sScramble: string; sTestId: string }) {
  const elText = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = elText.current;
    const elHalf = el?.parentElement;
    if (!el || !elHalf) return;
    const fit = () => {
      el.style.fontSize = "";
      let nSize = parseFloat(getComputedStyle(el).fontSize);
      while (nSize > N_MIN_SCRAMBLE_PX && el.scrollHeight > el.clientHeight + 1) {
        nSize -= 0.5;
        el.style.fontSize = `${nSize}px`;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(elHalf);
    return () => observer.disconnect();
  });
  return (
    <p ref={elText} className="hide-when-active min-h-0 !shrink w-full overflow-hidden text-center font-mono text-[13px] leading-snug font-semibold md:text-[15px]" data-testid={sTestId}>
      <ScrambleText sScramble={sScramble} sWidth="var(--time-room)" />
    </p>
  );
}

interface Celebration {
  sRoundId: string;
  outcome: RoundOutcome;
  nDiffMs: number | null;
}

interface HalfProps {
  session: VersusSession;
  nPlayer: 0 | 1;
  sScramble: string;
  bCanStart: boolean;
  sWaiting: string | null;
  lastResult: { sRoundId: string; result: VersusResult } | null;
  celebration: Celebration | null;
  onResult: (nPlayer: 0 | 1, result: SolveResult) => void;
  onPenalty: (nPlayer: 0 | 1, sRoundId: string, result: VersusResult) => void;
}

function VersusHalf({ session, nPlayer, sScramble, bCanStart, sWaiting, lastResult, celebration, onResult, onPenalty }: HalfProps) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const bCanStartRef = useRef(bCanStart);
  useEffect(() => {
    bCanStartRef.current = bCanStart;
  });
  const nDp = settings.nTimesDp;
  // The last result (after a reload or a penalty change) on the display while the half is at rest.
  const sShown = lastResult ? formatResult(lastResult.result.timeMs, lastResult.result.penalty, nDp) : formatMs(0, nDp);
  const timer = useToolTimer(elRoot, elSurface, elTime, { canStart: () => bCanStartRef.current, onResult: (r) => onResult(nPlayer, r), sRestText: sShown });
  const stats = playerStats(session.rounds, nPlayer);
  const bBld = /^\d{3}bf$/.test(session.event);
  const aSuccess = session.rounds.flatMap((r) => (r.results[nPlayer] ? [r.results[nPlayer]] : []));
  const sSuccess = aSuccess.length === 0 ? "-" : `${Math.round((aSuccess.filter((r) => r.penalty !== "dnf").length / aSuccess.length) * 100)}%`;
  const bMine = celebration !== null && celebration.outcome !== null;
  const sOutcome = !bMine ? undefined : celebration.outcome === "tie" ? "tie" : celebration.outcome === nPlayer ? "win" : "lose";
  const sName = session.players[nPlayer] || `Player ${nPlayer + 1}`;

  return (
    <div
      ref={elRoot}
      className={`timer-root versus-half relative min-h-0 flex-1 overflow-hidden ${nPlayer === 0 ? "rotate-180 landscape:rotate-0" : ""}`}
      data-phase="idle"
      data-outcome={sOutcome}
      data-testid={`versus-half-${nPlayer}`}
    >
      <div ref={elSurface} className="absolute inset-0" data-testid={`versus-surface-${nPlayer}`} />
      <div className="pointer-events-none relative flex h-full flex-col items-center justify-center gap-2 px-4 pt-9 pb-3 *:shrink-0">
        <span className="hide-when-active absolute top-3 left-4 text-sm font-semibold text-muted" data-testid={`versus-name-${nPlayer}`}>
          {sName}
        </span>
        <FittedScramble sScramble={sScramble} sTestId={`versus-scramble-${nPlayer}`} />
        <div ref={elTime} className="time-display leading-none" data-testid={`versus-time-${nPlayer}`}>
          {formatMs(0, nDp)}
        </div>
        {sOutcome === "win" && (
          <p className="flex items-center gap-2" data-testid={`versus-banner-${nPlayer}`}>
            <Crown nSize={22} />
            <span className="versus-banner text-xl font-black tracking-wide">{sName.toUpperCase()} WINS</span>
          </p>
        )}
        {sOutcome === "lose" && celebration?.nDiffMs !== null && celebration?.nDiffMs !== undefined && (
          <p className="font-mono text-sm font-bold text-holding">+{formatMs(celebration.nDiffMs, nDp)}</p>
        )}
        {sOutcome === "tie" && <p className="versus-tie-text text-xl font-black tracking-wide">TIE</p>}
        {!celebration && lastResult && (
          <div className="hide-when-active pointer-events-auto flex gap-1.5" role="group" aria-label={`${sName}: penalty`}>
            {(["none", "plus2", "dnf"] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={lastResult.result.penalty === p}
                className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold ${lastResult.result.penalty === p ? "bg-accent text-white" : "bg-surface text-muted"}`}
                onClick={() => onPenalty(nPlayer, lastResult.sRoundId, { ...lastResult.result, penalty: p })}
              >
                {p === "none" ? "OK" : p === "plus2" ? "+2" : "DNF"}
              </button>
            ))}
          </div>
        )}
        {sWaiting && !celebration && <p className="hide-when-active text-sm text-muted">{sWaiting}</p>}
        <p className="hide-when-active flex gap-3 font-mono text-[11px] text-muted" data-testid={`versus-stats-${nPlayer}`}>
          <span>
            AO5 <b className="text-fg">{formatStat(stats.nAo5, nDp)}</b>
          </span>
          {bBld ? (
            <span>
              SUCCESS <b className="text-fg">{sSuccess}</b>
            </span>
          ) : (
            <span>
              AO12 <b className="text-fg">{formatStat(stats.nAo12, nDp)}</b>
            </span>
          )}
          <span>
            MEAN <b className="text-fg">{formatStat(stats.nMean, nDp)}</b>
          </span>
        </p>
        {settings.bShowCancelInspection && (
          <button type="button" className="show-when-inspecting pointer-events-auto absolute bottom-3 rounded-lg px-4 py-1 font-semibold text-muted" onClick={() => timer.dispatch({ type: "reset" })}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * The versus game (user request, approved mock-up): two halves (the top one turned for the player
 * opposite on a phone; side by side in landscape), the score in the middle. A round opens with a
 * new scramble only when both players finished the last one; a decided round is celebrated (glow,
 * confetti, crown, "+1" into the score) before the next scramble shows.
 */
export function VersusGame({ session, onClose }: { session: VersusSession; onClose: () => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const sKey = scrambleKey(session.event as EventId, session.scrambleType, settings.bldScrambleSpec, settings.stepScrambleSpec);
  const [queue] = useState(() => new ScrambleQueue(generateScramble, sKey));
  useEffect(() => queue.setEvent(sKey), [queue, sKey]);
  const slot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const [celebration, setCelebration] = useState<Celebration | null>(null);

  const last = session.rounds[session.rounds.length - 1];
  const openRound = last && (!last.results[0] || !last.results[1]) ? last : null;
  const winner = sessionWinner(session);
  const [nA, nB] = score(session.rounds);
  // The end can hang on a forgotten +2: the result steps aside for the penalty buttons.
  const [bCorrecting, setCorrecting] = useState(false);
  if (bCorrecting && winner === null) setCorrecting(false);

  // A new round when none is open, nothing is being celebrated and a scramble is there.
  useEffect(() => {
    if (openRound || celebration || winner !== null || slot.status !== "ready") return;
    startRound(session.id, slot.scramble);
    queue.advance();
  }, [openRound, celebration, winner, slot, session.id, queue]);

  useEffect(() => {
    if (!celebration) return;
    const nTimeout = window.setTimeout(() => setCelebration(null), N_CELEBRATE_MS);
    return () => window.clearTimeout(nTimeout);
  }, [celebration]);

  const lastResultOf = (nPlayer: 0 | 1) => {
    for (let i = session.rounds.length - 1; i >= 0; i--) {
      const round = session.rounds[i];
      const result = round?.results[nPlayer];
      if (round && result) return { sRoundId: round.id, result };
    }
    return null;
  };

  const onResult = (nPlayer: 0 | 1, result: SolveResult) => {
    const current = getVersusState().aSessions.find((s) => s.id === session.id);
    const round = current?.rounds[current.rounds.length - 1];
    if (!current || !round || round.results[nPlayer]) return;
    setRoundResult(session.id, round.id, nPlayer, { timeMs: result.nTimeMs, penalty: result.penalty });
    const after = getVersusState().aSessions.find((s) => s.id === session.id)?.rounds.find((r) => r.id === round.id);
    const outcome = after ? roundOutcome(after) : null;
    if (!after || outcome === null) return;
    const [a, b] = after.results;
    const nDiff = a && b && a.penalty !== "dnf" && b.penalty !== "dnf" ? Math.abs(a.timeMs + (a.penalty === "plus2" ? 2000 : 0) - b.timeMs - (b.penalty === "plus2" ? 2000 : 0)) : null;
    setCelebration({ sRoundId: after.id, outcome, nDiffMs: nDiff });
    triggerHaptic("success");
    // Confetti from the winning half's centre (both halves for a tie).
    const aWinners = outcome === "tie" ? [0, 1] : [outcome];
    for (const n of aWinners) {
      const box = document.querySelector(`[data-testid="versus-half-${n}"]`)?.getBoundingClientRect();
      if (box) launchConfetti(box.left + box.width / 2, box.top + box.height / 2);
    }
  };

  const onPenalty = (nPlayer: 0 | 1, sRoundId: string, result: VersusResult) => setRoundResult(session.id, sRoundId, nPlayer, result);

  const sScramble = openRound ? openRound.scramble : slot.status === "loading" ? "Generating scramble..." : slot.status === "error" ? "Scramble failed, retrying..." : (last?.scramble ?? "");
  const halfProps = (nPlayer: 0 | 1) => {
    const sOther = session.players[1 - nPlayer] || `Player ${2 - nPlayer}`;
    return {
      session,
      nPlayer,
      sScramble,
      bCanStart: openRound !== null && openRound.results[nPlayer] === null && !celebration && winner === null,
      sWaiting: openRound && openRound.results[nPlayer] && !openRound.results[1 - nPlayer] ? `Waiting for ${sOther}...` : null,
      lastResult: lastResultOf(nPlayer),
      celebration,
      onResult,
      onPenalty,
    };
  };
  const type = getScrambleType(session.scrambleType);
  const nPlusOne = celebration && celebration.outcome !== null ? celebration.outcome : null;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg landscape:flex-row" data-testid="versus-game">
      <VersusHalf {...halfProps(0)} />
      <div className="relative z-10 flex h-[78px] shrink-0 items-center justify-center border-y border-surface bg-surface-2 landscape:h-auto landscape:w-[132px] landscape:flex-col landscape:border-x landscape:border-y-0">
        <button type="button" aria-label="Close versus" className="absolute left-3 flex h-9 w-9 items-center justify-center rounded-full bg-surface text-muted landscape:top-3 landscape:left-1/2 landscape:-translate-x-1/2" onClick={onClose}>
          <CloseIcon />
        </button>
        <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[11px] text-muted landscape:static landscape:mb-2 landscape:translate-x-0" data-testid="versus-event">
          {getEvent(session.event as EventId).name} &middot; {type ? type.name : "WCA"}
        </span>
        <p className="flex items-center gap-3 font-mono text-[40px] leading-none font-black landscape:flex-col landscape:gap-1" aria-label={`Score ${nA} to ${nB}`} data-testid="versus-score">
          <span key={`a${nA}`} className={`versus-score-pop relative ${nPlusOne === 0 || nPlusOne === "tie" ? "text-gradient-from" : ""}`}>
            {nA}
            {(nPlusOne === 0 || nPlusOne === "tie") && <span className="versus-plus-one absolute top-1/2 right-full mr-1.5 -translate-y-1/2 text-base text-ready">+1</span>}
          </span>
          <span className="text-[28px] text-muted landscape:hidden">:</span>
          <span key={`b${nB}`} className={`versus-score-pop relative ${nPlusOne === 1 || nPlusOne === "tie" ? "text-gradient-from" : ""}`}>
            {nB}
            {(nPlusOne === 1 || nPlusOne === "tie") && <span className="versus-plus-one absolute top-1/2 left-full ml-1.5 -translate-y-1/2 text-base text-ready">+1</span>}
          </span>
        </p>
        <span className="absolute right-3 rounded-md bg-surface px-2 py-1 text-[11px] text-muted landscape:static landscape:mt-2" data-testid="versus-round">
          Round {Math.max(1, session.rounds.length)}
        </span>
      </div>
      <VersusHalf {...halfProps(1)} />
      {winner !== null && !celebration && !bCorrecting && <SessionWin session={session} winner={winner} nA={nA} nB={nB} onCorrect={() => setCorrecting(true)} onClose={onClose} />}
    </div>
  );
}

function SessionWin({ session, winner, nA, nB, onCorrect, onClose }: { session: VersusSession; winner: RoundOutcome; nA: number; nB: number; onCorrect: () => void; onClose: () => void }) {
  useEffect(() => {
    launchConfetti(window.innerWidth / 2, window.innerHeight / 2);
    triggerHaptic("success");
  }, []);
  const sName = winner === "tie" ? null : session.players[winner as 0 | 1] || `Player ${(winner as number) + 1}`;
  return (
    <div className="versus-session-win absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-bg/85 px-6 text-center" role="dialog" aria-label="Session over" data-testid="versus-session-win">
      <Crown nSize={56} />
      <p className="versus-banner text-3xl font-black">{sName ? `${sName.toUpperCase()} WINS THE SESSION` : "A DRAW!"}</p>
      <p className="font-mono text-4xl font-black">
        {nA} : {nB}
      </p>
      <button type="button" className="rounded-xl bg-accent px-6 py-2.5 font-semibold text-white" onClick={onClose}>
        Back to the list
      </button>
      <button type="button" className="h-11 px-4 font-semibold text-accent-text" onClick={onCorrect}>
        Correct a penalty
      </button>
    </div>
  );
}
