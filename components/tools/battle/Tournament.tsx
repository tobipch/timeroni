"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon, CrownSolidIcon } from "@/components/Icons";
import { S_PRIMARY, S_ROOM_CARD, Segmented } from "@/components/tools/RoomParts";
import { RoomTimer, type RoomResult, type RoomTimerTexts } from "@/components/tools/RoomTimer";
import type { CbRoomState } from "@/lib/battle/protocol";
import { N_CB_DNF } from "@/lib/battle/rules";
import { A_CUP_WINS, championOf, currentRound, foeOf, isOpen, isOut, N_CUP_MAX_PLAYERS, N_CUP_MIN_PLAYERS, openMatchOf, podium, roundName, type CupDraw, type CupMatchView, type CupView, type CupWins } from "@/lib/battle/tournament";
import { launchConfetti } from "@/lib/platform/confetti";
import { triggerHaptic } from "@/lib/platform/haptics";
import { generateScramble } from "@/lib/scramble/cubing";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { N_SCRAMBLE_BACKUP_MS, type BattleActions } from "./useBattleRoom";

/*
 * Tournament in Cube Battle (user request, approved prototype "Tournament", 2026-12-23): its settings, the
 * bracket, the own match (a screen of its own) and the podium. Rules: lib/battle/tournament.ts.
 */

type Format = (nMs: number) => string;
const S_TITLE = "text-[28px] leading-tight font-bold";
const S_SECOND = "h-[52px] w-full shrink-0 rounded-2xl bg-surface text-[17px] font-extrabold text-accent-text shadow-sm";
const nameIn = (cup: CupView, sPid: string | null): string => cup.aPlayers.find((p) => p.pid === sPid)?.name ?? "";

interface SetupProps {
  eventButton: ReactNode;
  state: CbRoomState;
  sPid: string;
  format: Format;
  onStart: (nTo: CupWins, draw: CupDraw) => Promise<boolean>;
}

/** Who takes part, how long a match is, and the draw. */
export function CupSetup({ eventButton, state, sPid, format, onStart }: SetupProps) {
  const [sTo, setTo] = useState("2");
  const [draw, setDraw] = useState<CupDraw>("average");
  const [bBusy, setBusy] = useState(false);
  const averageOf = (s: string) => state.mAverages[s] ?? null;
  const aPlayers = state.members.filter((m) => m.bActive);
  // In the order the draw will use; without an average at the end.
  const aShown = draw === "average" ? [...aPlayers].sort((a, b) => (averageOf(a.pid) ?? 1e9) - (averageOf(b.pid) ?? 1e9)) : aPlayers;
  const n = aPlayers.length;
  const sHint = n < N_CUP_MIN_PLAYERS ? "Invite at least one more player." : n > N_CUP_MAX_PLAYERS ? `A tournament has up to ${N_CUP_MAX_PLAYERS} players.` : null;
  return (
    <div className="flex flex-1 flex-col gap-4" data-testid="cup-setup">
      <div className="-mb-2 flex h-10 items-center gap-3">
        {eventButton}
        <h3 className="font-bold">
          {n} {n === 1 ? "player" : "players"} in the room
        </h3>
      </div>
      <section className={S_ROOM_CARD}>
        <ul className="grid grid-cols-2 gap-x-5" data-testid="cup-players">
          {aShown.map((m) => {
            const nAverage = averageOf(m.pid);
            return (
              <li key={m.pid} className="flex min-h-9 items-center justify-between gap-2 text-[15px]">
                <span className="min-w-0 truncate">{m.pid === sPid ? `${m.name} (you)` : m.name}</span>
                {draw === "average" && <span className="shrink-0 font-mono text-muted">{nAverage === null ? "\u2013" : format(nAverage)}</span>}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="px-1">A match goes to</h3>
        <Segmented sLabel="A match goes to" aOptions={A_CUP_WINS.map((k) => [String(k), k === 1 ? "1 win" : `${k} wins`] as const)} value={sTo} onPick={setTo} />
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="px-1">Draw</h3>
        <Segmented
          sLabel="Draw"
          aOptions={[
            ["average", "By average"],
            ["random", "Random"],
          ]}
          value={draw}
          onPick={setDraw}
        />
        <p className="px-1 text-sm text-muted">{draw === "average" ? "The fastest players only meet late." : "Everyone can meet everyone."}</p>
      </section>
      <div className="mt-auto flex flex-col gap-2">
        {sHint && <p className="text-center text-[15px] text-muted">{sHint}</p>}
        <button
          type="button"
          className={S_PRIMARY}
          disabled={sHint !== null || bBusy}
          onClick={() => {
            setBusy(true);
            void onStart(Number(sTo) as CupWins, draw).finally(() => setBusy(false));
          }}
        >
          Start tournament
        </button>
      </div>
    </div>
  );
}

/** One player's line in a match of the bracket. */
function Side({ cup, match, side }: { cup: CupView; match: CupMatchView; side: "a" | "b" }) {
  const sPid = match[side];
  const bLost = match.winner !== null && match.winner !== sPid;
  const bScore = match.a !== null && match.b !== null;
  return (
    <span className={`flex h-9 items-center justify-between gap-1.5 px-2.5 ${side === "b" ? "border-t border-muted/20" : ""} ${bLost ? "text-muted" : match.winner !== null ? "font-bold" : ""}`}>
      <span className="min-w-0 truncate">{sPid ? nameIn(cup, sPid) : side === "b" && match.bFree ? <span className="text-muted">free</span> : "\u2013"}</span>
      {bScore && <span className="font-mono">{match.bLeft && bLost ? "left" : side === "a" ? match.nA : match.nB}</span>}
    </span>
  );
}

function Bracket({ cup, sPid }: { cup: CupView; sPid: string }) {
  const nRounds = cup.aRounds.length;
  return (
    // Four rounds (more than 8 players) are wider than a phone: the bracket scrolls sideways.
    <div className="-mx-4 flex min-h-[260px] flex-1 overflow-x-auto px-4 pb-1">
      <ol className="flex min-w-full gap-2.5" aria-label="Bracket" data-testid="cup-bracket">
        {cup.aRounds.map((aMatches, r) => (
          <li key={r} className={`flex flex-1 basis-0 flex-col ${nRounds > 3 ? "min-w-[116px]" : "min-w-0"} ${nRounds === 1 ? "max-w-[220px]" : ""}`}>
            <h3 className="pb-1 text-center text-[13px] text-muted">{roundName(nRounds, r, "short")}</h3>
            <ul className="flex flex-1 flex-col justify-around gap-2">
              {aMatches.map((m, i) => (
                <li key={i} className={`rounded-xl bg-surface text-sm shadow-sm ${isOpen(m) && (m.a === sPid || m.b === sPid) ? "outline-2 outline-accent" : ""}`} data-testid="cup-match">
                  <Side cup={cup} match={m} side="a" />
                  <Side cup={cup} match={m} side="b" />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Why there is nothing to do right now. */
function waitText(cup: CupView, sPid: string): string {
  if (!cup.aPlayers.some((p) => p.pid === sPid)) return "This one has started already. You're in the next tournament.";
  if (isOut(cup, sPid)) return "You're out, but you can keep watching.";
  for (const [r, aMatches] of cup.aRounds.entries()) {
    const i = aMatches.findIndex((m) => m.winner === null && (m.a === sPid || m.b === sPid));
    const match = aMatches[i];
    if (!match) continue;
    const before = cup.aRounds[r - 1]?.[i * 2 + (match.a === sPid ? 1 : 0)];
    return before?.a && before.b ? `You're in the next round. Waiting for ${nameIn(cup, before.a)} or ${nameIn(cup, before.b)}...` : "You're in the next round. Waiting for the others...";
  }
  return "";
}

interface BracketProps {
  cup: CupView;
  sPid: string;
  sEventName: string;
  onMatch: (nRound: number, nIndex: number) => void;
  onNew: () => void;
}

/** The bracket while the tournament runs, the podium when it is over. */
export function CupOverview({ cup, sPid, sEventName, onMatch, onNew }: BracketProps) {
  const [bBracket, setBracket] = useState(false);
  const sChampion = championOf(cup);
  const bWon = sChampion === sPid;
  useEffect(() => {
    if (!bWon) return;
    launchConfetti(window.innerWidth / 2, window.innerHeight * 0.4);
    triggerHaptic("success");
  }, [bWon]);
  const top = podium(cup);
  if (top && !bBracket) {
    const step = (aNames: readonly string[], nPlace: 1 | 2 | 3) => (
      <li className="flex min-w-0 flex-col items-center gap-2 text-center" data-testid={`cup-place-${nPlace}`}>
        {nPlace === 1 && <CrownSolidIcon width="38" height="38" className="text-[#c98a00]" />}
        <span className="flex w-full flex-col font-bold">
          {aNames.map((s) => (
            <span key={s} className="truncate">
              {s}
            </span>
          ))}
        </span>
        <span className={`grid w-full place-items-center rounded-t-2xl text-2xl font-black ${nPlace === 1 ? "h-32 bg-accent text-white" : nPlace === 2 ? "h-[84px] bg-surface" : "h-[60px] bg-surface"}`}>{nPlace}</span>
      </li>
    );
    return (
      <div className="flex flex-1 flex-col gap-3" data-testid="cup-end">
        <div className="my-auto flex flex-col gap-8 py-4">
          <h2 className={`${S_TITLE} text-center text-balance`}>{bWon ? "You win the tournament!" : `${nameIn(cup, sChampion)} wins the tournament`}</h2>
          <ol className="grid grid-cols-3 items-end gap-2">
            {top.second ? step([nameIn(cup, top.second)], 2) : <li />}
            {step([nameIn(cup, top.first)], 1)}
            {top.aThird.length > 0 ? step(top.aThird.map((s) => nameIn(cup, s)), 3) : <li />}
          </ol>
        </div>
        <button type="button" className={S_PRIMARY} onClick={onNew}>
          New tournament
        </button>
        <button type="button" className={S_SECOND} onClick={() => setBracket(true)}>
          See the bracket
        </button>
      </div>
    );
  }
  const mine = openMatchOf(cup, sPid);
  const sFoe = mine ? nameIn(cup, foeOf(mine.match, sPid)) : "";
  const bBegun = mine !== null && (mine.match.last !== null || mine.match.nMyMs !== null);
  return (
    <div className="flex flex-1 flex-col gap-3 pt-1" data-testid="cup-overview">
      <div>
        <h2 className={S_TITLE}>{sChampion ? "Final result" : roundName(cup.aRounds.length, currentRound(cup), "title")}</h2>
        <p className="text-muted">
          {sEventName}, first to {cup.nTo}
        </p>
      </div>
      <Bracket cup={cup} sPid={sPid} />
      {sChampion ? (
        <button type="button" className={S_PRIMARY} onClick={() => setBracket(false)}>
          Back
        </button>
      ) : mine ? (
        <button type="button" className={S_PRIMARY} onClick={() => onMatch(mine.nRound, mine.nIndex)}>
          {bBegun ? "Continue" : "Start"} against {sFoe}
        </button>
      ) : (
        <p className="flex min-h-[52px] items-center justify-center text-center text-[15px] text-balance text-muted" role="status" data-testid="cup-wait">
          {waitText(cup, sPid)}
        </p>
      )}
    </div>
  );
}

interface MatchProps {
  room: BattleActions;
  cup: CupView;
  nRound: number;
  nIndex: number;
  sPid: string;
  t: RoomTimerTexts;
  format: Format;
  /** "Add to my session" and where the last time was saved, as in a battle. */
  footer: ReactNode;
  note: ReactNode;
  onSaveTime: (event: EventId, sScramble: string, result: RoomResult) => Promise<void>;
  onActive: (bActive: boolean) => void;
  onBack: () => void;
}

/** The own match on a screen of its own: both players on top, scramble and timer below; the result after every solve. */
export function CupMatch({ room, cup, nRound, nIndex, sPid, t, format, footer, note, onSaveTime, onActive, onBack }: MatchProps) {
  const match = cup.aRounds[nRound]?.[nIndex] as CupMatchView;
  /** Solves whose result was closed with "Next solve" (or that were over before this screen opened). */
  const [nSeen, setSeen] = useState(match.last?.nSolve ?? 0);
  const sFoe = foeOf(match, sPid) ?? "";
  const sFoeName = nameIn(cup, sFoe);
  const event = cup.event as EventId;
  const { nSolve, last, winner } = match;
  const at = { nId: cup.nId, nCupRound: nRound, nIndex, nSolve };
  const bResult = winner !== null || (last !== null && last.nSolve > nSeen);

  // The first player's device makes the scramble; the other one steps in when it does not arrive.
  const sendRef = useRef((s: string) => room.sendCupScramble(at, s));
  useEffect(() => {
    sendRef.current = (s: string) => room.sendCupScramble(at, s);
  });
  const bNeedScramble = winner === null && match.sScramble === null;
  const bFirst = match.a === sPid;
  useEffect(() => {
    if (!bNeedScramble) return;
    let bCancelled = false;
    const nTimeout = window.setTimeout(
      () => {
        generateScramble(event).then(
          (sScramble) => {
            if (!bCancelled) void sendRef.current(sScramble);
          },
          // The scramble worker failed: the other device provides one.
          (cause: unknown) => console.warn("Tournament scramble failed:", cause),
        );
      },
      bFirst ? 0 : N_SCRAMBLE_BACKUP_MS,
    );
    return () => {
      bCancelled = true;
      window.clearTimeout(nTimeout);
    };
  }, [bNeedScramble, bFirst, event, nSolve]);

  const nWon = bResult && last !== null ? (last.winner === sPid ? 1 : last.winner === null ? 0 : -1) : 0;
  useEffect(() => {
    if (nWon > 0) triggerHaptic("success");
  }, [nWon, nSolve]);

  const mine = (n: "ms" | "points", s: string) => (n === "ms" ? (last ? (match.a === s ? last.nAMs : last.nBMs) : null) : match.a === s ? match.nA : match.nB) ?? 0;
  const card = (s: string) => {
    const bMe = s === sPid;
    const nPoints = mine("points", s);
    const sTime = bResult && last ? format(mine("ms", s)) : bMe ? (match.nMyMs !== null ? format(match.nMyMs) : "\u2013") : match.aDone.includes(s) ? "done" : "solving";
    return (
      <li key={s} className={`flex min-w-0 flex-col gap-2 rounded-2xl p-4 ${bResult && last?.winner === s ? "bg-ready/20" : "bg-surface shadow-sm"} ${bMe ? "outline-2 outline-accent" : ""}`} data-testid={bMe ? "cup-me" : "cup-foe"}>
        <b className="truncate text-[17px]">{bMe ? "You" : sFoeName}</b>
        <span className="flex gap-1.5" role="img" aria-label={`${nPoints} of ${cup.nTo} wins`}>
          {Array.from({ length: cup.nTo }, (_, i) => (
            <i key={i} className={`h-3 w-3 rounded-full ${i < nPoints ? "bg-[#c98a00]" : "bg-muted/25"}`} />
          ))}
        </span>
        <span className="truncate font-mono text-[22px] font-bold">{sTime}</span>
      </li>
    );
  };

  const bFinal = nRound === cup.aRounds.length - 1;
  const sTitle =
    winner === sPid ? (bFinal ? "You won the final!" : "You're through!") : winner !== null ? `${sFoeName} wins the match` : nWon > 0 ? "Your point" : nWon < 0 ? `Point for ${sFoeName}` : "No point";
  const nGap = last && last.nAMs !== N_CB_DNF && last.nBMs !== N_CB_DNF ? Math.abs(last.nAMs - last.nBMs) : null;
  const sSub = match.bLeft ? `${sFoeName} left the room.` : last === null ? "" : last.winner === null ? (nGap === 0 ? "The same time. This solve is repeated." : "Two DNFs. This solve is repeated.") : nGap === null ? "" : `${format(nGap)} s ${nWon > 0 ? "faster" : "slower"}`;

  return (
    <div className="flex flex-1 flex-col gap-3" data-testid="cup-play">
      <header className="flex h-11 shrink-0 items-center justify-between gap-2">
        <button type="button" className="flex h-11 items-center gap-0.5 pr-3 text-[17px] font-medium text-accent-text" onClick={onBack}>
          <ChevronLeftIcon />
          Bracket
        </button>
        <span className="truncate text-[15px] text-muted">
          {roundName(cup.aRounds.length, nRound, "one")}, first to {cup.nTo}
        </span>
      </header>
      <ul className="grid shrink-0 grid-cols-2 gap-2.5">{[sPid, sFoe].map(card)}</ul>
      {bResult ? (
        <>
          <div className="m-auto py-6 text-center" role="status" data-testid="cup-result">
            <h2 className={S_TITLE}>{sTitle}</h2>
            <p className="mt-1 text-[17px] text-muted">{sSub}</p>
          </div>
          {/* Focused: Enter goes on without the mouse. */}
          <button type="button" autoFocus className={S_PRIMARY} onClick={() => (winner !== null ? onBack() : setSeen(last?.nSolve ?? 0))}>
            {winner !== null ? "Continue" : "Next solve"}
          </button>
        </>
      ) : (
        <section className="flex min-h-[290px] flex-1 flex-col rounded-[26px] bg-surface p-3.5 shadow-sm">
          <RoomTimer
            t={t}
            formatTime={format}
            sTestPrefix="cb"
            sScramble={match.sScramble}
            sPuzzle={getEvent(event).puzzle}
            bCanStart={match.nMyMs === null}
            nMyMs={match.nMyMs}
            aWaitingFor={[sFoeName]}
            nRound={nSolve}
            onSubmit={async (nMs, result) => {
              const { sScramble } = match;
              const bOk = await room.submitCup(at, nMs);
              if (bOk && sScramble) await onSaveTime(event, sScramble, result);
              return bOk;
            }}
            onActive={onActive}
            onOwnResult={() => undefined}
            footer={footer}
            note={note}
          />
        </section>
      )}
    </div>
  );
}
