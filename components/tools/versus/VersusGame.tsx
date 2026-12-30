"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { CloseIcon, CubeIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { launchConfetti } from "@/lib/platform/confetti";
import { triggerHaptic } from "@/lib/platform/haptics";
import { generateScramble } from "@/lib/scramble/cubing";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { toolStash } from "@/lib/scramble/scrambleStash";
import { getScrambleType, scrambleKey } from "@/lib/scramble/scrambleTypes";
import { formatStat } from "@/lib/stats/format";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import type { SolveResult } from "@/lib/timer/machine";
import { formatMs, formatResult } from "@/lib/timer/time";
import { DNF, effectiveMs } from "@/lib/stats/average";
import { isRoundOpen, playerStats, roundWinners, score, sessionWinners, type VersusResult, type VersusSession } from "@/lib/versus/model";
import { getVersusState, setRoundResult, startRound } from "@/lib/versus/store";
import { useToolTimer } from "@/components/tools/useToolTimer";

const playerName = (session: VersusSession, nPlayer: number): string => session.players[nPlayer] || `Player ${nPlayer + 1}`;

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

const N_MIN_SCRAMBLE_PX = 7;

/**
 * The scramble gets the room its half leaves (user-facing bug: 5x5 to 7x7 and Megaminx lost their last lines on a
 * phone): the text shrinks until all of it is there.
 */
function FittedScramble({ sScramble, sTestId, bLarge = false, bShared = false }: { sScramble: string; sTestId: string; bLarge?: boolean; /** One for all players of a side: it stays while somebody solves. */ bShared?: boolean }) {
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
    <p ref={elText} className={`min-h-0 !shrink w-full overflow-hidden text-center font-mono leading-snug font-semibold ${bLarge ? "text-[20px] text-balance md:text-[28px]" : "text-[13px] md:text-[15px]"} ${bShared ? "max-h-full" : "versus-own-scramble hide-when-active"}`} data-testid={sTestId}>
      <ScrambleText sScramble={sScramble} sWidth="var(--time-room)" />
    </p>
  );
}

/** Players next to each other read one scramble (user request): a strip along the band, across their parts. Touches go through to the timers. */
function SharedScramble({ sSide, sScramble }: { sSide: "top" | "bottom"; sScramble: string }) {
  return (
    <div className="versus-strip pointer-events-none relative z-[1] flex flex-col justify-center px-4 py-1.5" data-side={sSide}>
      <FittedScramble sScramble={sScramble} sTestId={`versus-scramble-${sSide}`} bLarge bShared />
    </div>
  );
}

interface Celebration {
  sRoundId: string;
  aWinners: readonly number[];
  /** How much slower each player was than the best; null with a DNF. */
  aDiffMs: readonly (number | null)[];
}

interface HalfProps {
  session: VersusSession;
  nPlayer: number;
  sScramble: string;
  bCanStart: boolean;
  sWaiting: string | null;
  lastResult: { sRoundId: string; result: VersusResult } | null;
  celebration: Celebration | null;
  onResult: (nPlayer: number, result: SolveResult) => void;
  onPenalty: (nPlayer: number, sRoundId: string, result: VersusResult) => void;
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
  const sOutcome = !celebration ? undefined : !celebration.aWinners.includes(nPlayer) ? "lose" : celebration.aWinners.length > 1 ? "tie" : "win";
  const nDiffMs = celebration?.aDiffMs[nPlayer] ?? null;
  const sName = playerName(session, nPlayer);
  // Three and four players: small tiles, so everything around the scramble gets tighter.
  const bTight = session.players.length > 2;
  // Only the one at the top of three has a side alone, and that not in landscape (globals.css hides it there).
  const bOwnScramble = !bTight || (session.players.length === 3 && nPlayer === 0);

  return (
    <div
      ref={elRoot}
      className="timer-root versus-half relative min-h-0 min-w-0 overflow-hidden"
      data-seat={nPlayer}
      data-phase="idle"
      data-outcome={sOutcome}
      data-testid={`versus-half-${nPlayer}`}
    >
      <div ref={elSurface} className="absolute inset-0" data-testid={`versus-surface-${nPlayer}`} />
      <div className={`versus-content pointer-events-none relative flex h-full flex-col items-center justify-center *:shrink-0 ${bTight ? "gap-1 px-2 pt-7 pb-2" : "gap-2 px-4 pt-9 pb-3"}`}>
        <span className={`versus-name hide-when-active absolute flex gap-2 text-sm font-semibold text-muted ${bTight ? "inset-x-3 top-1.5" : "inset-x-4 top-3"}`} data-testid={`versus-name-${nPlayer}`}>
          <span className="truncate">{sName}</span>
          {/* The band is upside down for the players at the top: here everybody reads their own points. */}
          {bTight && <b className="shrink-0 font-mono text-fg">{score(session)[nPlayer]}</b>}
        </span>
        {bOwnScramble && <FittedScramble sScramble={sScramble} sTestId={`versus-scramble-${nPlayer}`} bLarge={bTight} />}
        <div ref={elTime} className="time-display leading-none" data-testid={`versus-time-${nPlayer}`}>
          {formatMs(0, nDp)}
        </div>
        {sOutcome === "win" && (
          <p className="versus-beside flex max-w-full items-center gap-2" data-testid={`versus-banner-${nPlayer}`}>
            <Crown nSize={22} />
            <span className={`versus-banner min-w-0 leading-tight font-black tracking-wide break-words ${bTight ? "text-base" : "text-xl"}`}>{sName.toUpperCase()} WINS</span>
          </p>
        )}
        {sOutcome === "lose" && nDiffMs !== null && (
          <p className="versus-beside font-mono text-sm font-bold text-holding" data-testid={`versus-diff-${nPlayer}`}>
            +{formatMs(nDiffMs, nDp)}
          </p>
        )}
        {sOutcome === "tie" && <p className="versus-beside versus-tie-text text-xl font-black tracking-wide">TIE</p>}
        {!celebration && lastResult && (
          <div className="versus-beside hide-when-active pointer-events-auto flex gap-1.5" role="group" aria-label={`${sName}: penalty`}>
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
        {sWaiting && !celebration && <p className="hide-when-active text-center text-sm leading-tight text-muted">{sWaiting}</p>}
        <p className={`versus-stats hide-when-active flex font-mono text-muted ${bTight ? "gap-2 text-center text-[10px] leading-tight" : "gap-3 text-[11px]"}`} data-testid={`versus-stats-${nPlayer}`}>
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

const A_ACTIVE = ["inspecting", "holding", "ready", "running", "stopped"];

/** Is a timer in use? Read from the page: the phases are no React state (no work during a solve). */
const isAnyActive = (): boolean => [...document.querySelectorAll<HTMLElement>(".versus-half")].some((el) => A_ACTIVE.includes(el.dataset.phase ?? ""));

/**
 * Two players' score as one of them reads it, the own points first and brighter (user feedback: the only score was
 * upright for the player at the bottom, with the opponent's points on their side). Side by side in landscape there is
 * one score for both, in the order of the seats.
 */
function DuelScore({ session, nViewer, celebration }: { session: VersusSession; nViewer: 0 | 1; celebration: Celebration | null }) {
  const [nA = 0, nB = 0] = score(session);
  const bTop = nViewer === 0;
  const points = (nPlayer: 0 | 1, nPoints: number) => {
    const bUp = celebration?.aWinners.includes(nPlayer) ?? false;
    // "+1" goes outside; the bottom player's score is mirrored while upright.
    const sOutside = nPlayer === 0 ? (bTop ? "right-full mr-1.5" : "left-full ml-1.5 landscape:right-full landscape:left-auto landscape:mr-1 landscape:ml-0") : bTop ? "left-full ml-1.5" : "right-full mr-1.5 landscape:right-auto landscape:left-full landscape:mr-0 landscape:ml-1";
    return (
      <span key={`${nPlayer}-${nPoints}`} className={`versus-score-pop relative ${bUp ? "text-gradient-from" : nPlayer === nViewer ? "" : "text-muted landscape:text-fg"}`}>
        {nPoints}
        {bUp && <span className={`versus-plus-one absolute top-1/2 -translate-y-1/2 text-base text-ready ${sOutside}`}>+1</span>}
      </span>
    );
  };
  return (
    <p
      className={`flex items-center gap-2.5 font-mono text-[32px] leading-none font-black landscape:gap-1 landscape:text-[30px] ${bTop ? "rotate-180 landscape:hidden" : "flex-row-reverse landscape:flex-row"}`}
      aria-hidden={bTop || undefined}
      aria-label={bTop ? undefined : `Score: ${playerName(session, 0)} ${nA}, ${playerName(session, 1)} ${nB}`}
      data-testid={bTop ? "versus-score-top" : "versus-score"}
    >
      {points(0, nA)}
      <span className="text-[24px] text-muted">:</span>
      {points(1, nB)}
    </p>
  );
}

/** The score band: two players as "2 : 1", once for each side; three and four with their names, as nobody knows the order otherwise. */
function ScoreBand({ session, celebration, sScramble, onClose }: { session: VersusSession; celebration: Celebration | null; sScramble: string; onClose: () => void }) {
  const [bScramble, setScramble] = useState(false);
  const aScore = score(session);
  const type = getScrambleType(session.scrambleType);
  const sEvent = `${getEvent(session.event as EventId).name} \u00b7 ${type ? type.name : "WCA"}`;
  const sRound = `Round ${Math.max(1, session.rounds.length)}`;
  const isUp = (n: number) => celebration?.aWinners.includes(n) ?? false;
  const S_ROUND_BUTTON = "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-muted";
  if (session.players.length > 2) {
    return (
      <div className="versus-band versus-band-many relative z-10 flex items-center gap-1 border-surface bg-surface-2 px-2" data-testid="versus-band">
        <button type="button" aria-label="Close versus" className={S_ROUND_BUTTON} onClick={onClose}>
          <CloseIcon />
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
          <p className="max-w-full truncate text-[11px] text-muted">
            <span data-testid="versus-event">{sEvent}</span> &middot; <span data-testid="versus-round">{sRound}</span>
          </p>
          <ol className="versus-scores flex w-full justify-center" aria-label="Score" data-testid="versus-score">
            {aScore.map((n, i) => (
              <li key={i} className="flex min-w-0 max-w-28 flex-1 flex-col items-center">
                <span className="max-w-full truncate px-0.5 text-[11px] leading-tight font-semibold text-muted">{playerName(session, i)}</span>
                <span key={n} className={`versus-score-pop relative font-mono text-2xl leading-none font-black ${isUp(i) ? "text-gradient-from" : ""}`}>
                  {n}
                  {isUp(i) && <span className="versus-plus-one absolute top-1/2 left-full ml-1 -translate-y-1/2 text-sm text-ready">+1</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <button
          type="button"
          aria-label="Show the scramble large"
          className={S_ROUND_BUTTON}
          onClick={() => {
            // It covers the timers: never while somebody solves, or their stop would be lost.
            if (!isAnyActive()) setScramble(true);
          }}
        >
          <CubeIcon width="20" height="20" />
        </button>
        <Modal sTitle="Scramble" bOpen={bScramble} onClose={() => setScramble(false)}>
          <p className="max-h-[70vh] overflow-y-auto text-center font-mono text-[22px] leading-relaxed font-semibold" data-testid="versus-scramble-large">
            <ScrambleText sScramble={sScramble} sWidth="(min(100vw, 28rem) - 5rem)" />
          </p>
        </Modal>
      </div>
    );
  }
  return (
    <div className="versus-band relative z-10 flex h-[92px] flex-col items-center justify-center gap-1 border-y border-surface bg-surface-2 landscape:h-auto landscape:gap-2 landscape:border-x landscape:border-y-0" data-testid="versus-band">
      <button type="button" aria-label="Close versus" className="absolute left-3 flex h-9 w-9 items-center justify-center rounded-full bg-surface text-muted landscape:top-3 landscape:left-1/2 landscape:-translate-x-1/2" onClick={onClose}>
        <CloseIcon />
      </button>
      <DuelScore session={session} nViewer={0} celebration={celebration} />
      <p className="max-w-[calc(100%-7rem)] truncate text-[11px] leading-tight text-muted landscape:order-last landscape:max-w-full landscape:px-1 landscape:text-center landscape:whitespace-normal">
        <span data-testid="versus-event">{sEvent}</span> &middot; <span data-testid="versus-round">{sRound}</span>
      </p>
      <DuelScore session={session} nViewer={1} celebration={celebration} />
    </div>
  );
}

/**
 * The versus game (user request, approved mock-up): one timer per player around the score (grid areas and which
 * ones are turned for the players opposite: globals.css, .versus-game). A round opens with a
 * new scramble only when all players finished the last one; a decided round is celebrated (glow,
 * confetti, crown, "+1" into the score) before the next scramble shows.
 */
export function VersusGame({ session, onClose }: { session: VersusSession; onClose: () => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const sKey = scrambleKey(session.event as EventId, session.scrambleType, settings.bldScrambleSpec, settings.stepScrambleSpec);
  const [queue] = useState(() => new ScrambleQueue(generateScramble, sKey, undefined, toolStash));
  useEffect(() => queue.setEvent(sKey), [queue, sKey]);
  const slot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const [celebration, setCelebration] = useState<Celebration | null>(null);

  const last = session.rounds[session.rounds.length - 1];
  const openRound = last && isRoundOpen(last) ? last : null;
  const aSessionWinners = sessionWinners(session);
  const bOver = aSessionWinners !== null;
  // The end can hang on a forgotten +2: the result steps aside for the penalty buttons.
  const [bCorrecting, setCorrecting] = useState(false);
  if (bCorrecting && !bOver) setCorrecting(false);

  // A new round when none is open, nothing is being celebrated and a scramble is there.
  useEffect(() => {
    if (openRound || celebration || bOver || slot.status !== "ready") return;
    startRound(session.id, slot.scramble);
    queue.advance();
  }, [openRound, celebration, bOver, slot, session.id, queue]);

  useEffect(() => {
    if (!celebration) return;
    const nTimeout = window.setTimeout(() => setCelebration(null), N_CELEBRATE_MS);
    return () => window.clearTimeout(nTimeout);
  }, [celebration]);

  const lastResultOf = (nPlayer: number) => {
    for (let i = session.rounds.length - 1; i >= 0; i--) {
      const round = session.rounds[i];
      const result = round?.results[nPlayer];
      if (round && result) return { sRoundId: round.id, result };
    }
    return null;
  };

  const onResult = (nPlayer: number, result: SolveResult) => {
    const current = getVersusState().aSessions.find((s) => s.id === session.id);
    const round = current?.rounds[current.rounds.length - 1];
    if (!current || !round || round.results[nPlayer]) return;
    setRoundResult(session.id, round.id, nPlayer, { timeMs: result.nTimeMs, penalty: result.penalty });
    const after = getVersusState().aSessions.find((s) => s.id === session.id)?.rounds.find((r) => r.id === round.id);
    const aWinners = after ? roundWinners(after) : null;
    if (!after || !aWinners) return;
    const aTimes = after.results.map((r) => (r ? effectiveMs(r) : DNF));
    const nBest = Math.min(...aTimes);
    const aDiffMs = aTimes.map((n) => (n === DNF ? null : n - nBest));
    setCelebration({ sRoundId: after.id, aWinners, aDiffMs });
    triggerHaptic("success");
    // Confetti from the middle of the winner's timer (of all who share a tie).
    for (const n of aWinners) {
      const box = document.querySelector(`[data-testid="versus-half-${n}"]`)?.getBoundingClientRect();
      if (box) launchConfetti(box.left + box.width / 2, box.top + box.height / 2);
    }
  };

  const onPenalty = (nPlayer: number, sRoundId: string, result: VersusResult) => setRoundResult(session.id, sRoundId, nPlayer, result);

  const sScramble = openRound ? openRound.scramble : slot.status === "loading" ? "Generating scramble..." : slot.status === "error" ? "Scramble failed, retrying..." : (last?.scramble ?? "");
  const halfProps = (nPlayer: number) => {
    const bDone = openRound !== null && openRound.results[nPlayer] !== null;
    const aMissing = openRound ? openRound.results.flatMap((r, i) => (r === null ? [playerName(session, i)] : [])) : [];
    return {
      session,
      nPlayer,
      sScramble,
      bCanStart: openRound !== null && !bDone && !celebration && !bOver,
      sWaiting: !bDone ? null : aMissing.length === 1 ? `Waiting for ${aMissing[0]}...` : `Waiting for ${aMissing.length} players...`,
      lastResult: lastResultOf(nPlayer),
      celebration,
      onResult,
      onPenalty,
    };
  };

  return (
    <div className="versus-game fixed inset-0 z-40 grid bg-bg" data-players={session.players.length} data-testid="versus-game">
      <VersusHalf {...halfProps(0)} />
      <ScoreBand session={session} celebration={celebration} sScramble={sScramble} onClose={onClose} />
      {session.players.slice(1).map((_, i) => (
        <VersusHalf key={i} {...halfProps(i + 1)} />
      ))}
      {session.players.length === 4 && <SharedScramble sSide="top" sScramble={sScramble} />}
      {session.players.length > 2 && <SharedScramble sSide="bottom" sScramble={sScramble} />}
      {aSessionWinners && !celebration && !bCorrecting && <SessionWin session={session} aWinners={aSessionWinners} onCorrect={() => setCorrecting(true)} onClose={onClose} />}
    </div>
  );
}

function SessionWin({ session, aWinners, onCorrect, onClose }: { session: VersusSession; aWinners: readonly number[]; onCorrect: () => void; onClose: () => void }) {
  useEffect(() => {
    launchConfetti(window.innerWidth / 2, window.innerHeight / 2);
    triggerHaptic("success");
  }, []);
  const [nFirst = 0] = aWinners;
  const aScore = score(session);
  const aRanked = aScore.map((nPoints, i) => ({ nPoints, i })).sort((a, b) => b.nPoints - a.nPoints);
  return (
    <div className="versus-session-win absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-bg/85 px-6 text-center landscape:gap-2" role="dialog" aria-label="Session over" data-testid="versus-session-win">
      <Crown nSize={56} />
      <p className="versus-banner text-3xl font-black">{aWinners.length === 1 ? `${playerName(session, nFirst).toUpperCase()} WINS THE SESSION` : "A DRAW!"}</p>
      <ol className="flex w-full max-w-64 flex-col gap-1 text-lg font-bold" aria-label="Final score">
        {aRanked.map(({ nPoints, i }) => (
          <li key={i} className={`flex justify-between gap-4 ${aWinners.includes(i) ? "" : "text-muted"}`}>
            <span className="truncate">{playerName(session, i)}</span>
            <span className="font-mono font-black">{nPoints}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="rounded-xl bg-accent px-6 py-2.5 font-semibold text-white" onClick={onClose}>
        Back to the list
      </button>
      <button type="button" className="h-11 px-4 font-semibold text-accent-text" onClick={onCorrect}>
        Correct a penalty
      </button>
    </div>
  );
}
