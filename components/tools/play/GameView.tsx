"use client";
import { useEffect, useRef } from "react";
import { HeartIcon } from "@/components/Icons";
import { canStop, deviation, isIn, isLobby, missing, N_MIN_PLAYERS, ordered, standing, type Base, type Player, type Result, type Standing } from "@/lib/play/game";
import type { PgGame, PgMember } from "@/lib/play/protocol";
import { eventName, fairText, formatDeviation, goalText, listNames, M_BASE_SOURCE, M_FAIR_SHORT } from "@/lib/play/texts";
import { formatMs, formatResult, type TimePrecision } from "@/lib/timer/time";
import { BaseField, useOwnBase } from "./GameOptions";
import { Clock, Middle, RunningTime, S_LINK } from "./parts";

export interface GameProps {
  game: PgGame;
  members: readonly PgMember[];
  sMe: string;
  nDp: TimePrecision;
  nClockMs: number;
  isBusy: () => boolean;
  /** Friends who were asked for this race and are not in it yet. */
  aInvited: readonly Invited[];
}
export interface Invited {
  id: string;
  name: string;
  answer: "" | "yes" | "no";
}

const S_WORD = "text-sm text-muted";
const S_VALUE = "font-mono text-[19px]";
const isOver = (game: PgGame, now: Standing): boolean => game.st === "end" || (game.st === "result" && now.bOver);

function Score({ game, player, bHit }: { game: PgGame; player: Player; bHit: boolean }) {
  if (game.type === "royale") {
    return (
      <span className="flex gap-[3px]" role="img" aria-label={`${player.nHearts} of ${game.n} hearts`}>
        {Array.from({ length: game.n }, (_, i) => (
          <HeartIcon key={i} width="15" height="15" className={i < player.nHearts ? "" : bHit && i === player.nHearts ? "text-holding" : "fill-none text-muted/60"} />
        ))}
      </span>
    );
  }
  if (game.n === 0) {
    return (
      <b className="min-w-8 text-right font-mono text-[22px]" aria-label={`${player.nPoints} points`} role="img">
        {player.nPoints}
      </b>
    );
  }
  return (
    <span className="flex gap-[3px]" role="img" aria-label={`${player.nPoints} of ${game.n} points`}>
      {Array.from({ length: game.n }, (_, i) => (
        <i key={i} className={`h-[11px] w-[11px] rounded-[3px] ${i < player.nPoints ? "bg-accent-text" : "border-[1.5px] border-muted/50"}`} />
      ))}
    </span>
  );
}

/** Everyone in the game: hearts or points, and the open round's times against the own number. */
export function GameRows({ game, members, sMe, nDp, nClockMs, isBusy, own, aInvited }: GameProps & { own: Pick<Result, "ms" | "pen"> | undefined }) {
  const elList = useRef<HTMLUListElement>(null);
  const now = standing(game);
  const bJoin = game.st === "join";
  const bRound = game.st === "result" && !now.bOver;
  const bOver = isOver(game, now);
  const sHit = bRound ? now.aHit.join() : "";
  // The one who loses a heart must not be hidden below the edge of the list.
  useEffect(() => {
    if (sHit) elList.current?.querySelector("[data-hit]")?.scrollIntoView({ block: "nearest" });
    else elList.current?.scrollTo({ top: 0 });
  }, [sHit]);

  const aWaiting = bJoin && game.type === "race" ? game.aAsked.filter((s) => !game.players.some((p) => p.pid === s)) : [];
  const baseText = (base: Base | null) => (game.fair === "real" || !base ? "" : `${bJoin ? "" : `${M_FAIR_SHORT[game.fair]} `}${formatMs(base.ms, nDp)}${bJoin ? `, ${M_BASE_SOURCE[base.src]}` : ""}`);
  const row = (sPid: string, sName: string, sSmall: string, score: React.ReactNode, right: React.ReactNode, sClass = "", bHit = false) => (
    <li key={sPid} data-hit={bHit || undefined} className={`grid min-h-12 grid-cols-[minmax(0,1fr)_auto_92px] items-center gap-2.5 border-t border-muted/20 py-0.5 first:border-t-0 ${sClass}`}>
      <span className="min-w-0 leading-tight">
        <b className="block truncate font-semibold">{sPid === sMe ? "You" : sName}</b>
        {sSmall && <small className="block truncate text-[13px] text-muted">{sSmall}</small>}
      </span>
      <span>{score}</span>
      <span className="text-right whitespace-nowrap">{right}</span>
    </li>
  );

  return (
    <ul ref={elList} tabIndex={0} aria-label="Everyone in the game" className="max-h-full overflow-y-auto overscroll-contain border-y border-muted/20" data-testid="play-game">
      {bJoin
        ? [
            ...game.players.map((p) => row(p.pid, p.name, baseText(p.base), null, <span className={game.type === "race" ? "text-sm text-accent-text" : S_WORD}>{game.type === "race" ? "joined" : p.pid === game.by ? "host" : ""}</span>)),
            ...aWaiting.map((s) => row(s, members.find((m) => m.pid === s)?.name ?? "Gone", "", null, <span className={S_WORD}>{game.aNo.includes(s) ? "not now" : "asked"}</span>, game.aNo.includes(s) ? "text-muted" : "")),
            ...aInvited.map((i) => row(i.id, i.name, "", null, <span className={S_WORD}>{i.answer === "no" ? "not now" : i.answer === "yes" ? "coming" : "asked"}</span>, i.answer === "no" ? "text-muted" : "")),
          ]
        : ordered(game, now).map((p, i) => {
            const result = game.cur.res[p.pid] ?? (p.pid === sMe ? own : undefined);
            const bGone = p.bLeft || (p.nOut > 0 && p.nOut < game.nRound);
            const bHit = bRound && now.aHit.includes(p.pid);
            const nStart = members.find((m) => m.pid === p.pid)?.nStartedAt ?? null;
            const nDeviation = result && game.fair !== "real" ? deviation(p, result) : null;
            const sValue = !result ? "" : nDeviation !== null ? formatDeviation(nDeviation) : formatResult(result.ms, result.pen, nDp);
            const sColor = bHit ? (game.type === "royale" ? "text-holding" : "text-accent-text") : "";
            const right = bOver ? (
              p.pid === now.winner ? (
                <span className={`${S_VALUE} text-accent-text`}>wins</span>
              ) : game.type === "royale" ? (
                <span className={S_WORD}>place {i + 1}</span>
              ) : null
            ) : bGone ? (
              <span className={S_WORD}>{p.bLeft ? "left" : "out"}</span>
            ) : result ? (
              <span className={`${S_VALUE} ${sColor}`}>{sValue}</span>
            ) : game.aDone.includes(p.pid) ? (
              <span className={S_WORD}>done</span>
            ) : nStart !== null && p.pid !== sMe ? (
              <RunningTime nSince={nStart + nClockMs} isBusy={isBusy} sClassName="text-[19px]" />
            ) : (
              <span className={S_WORD}>{p.pid === sMe ? "your turn" : "scrambles"}</span>
            );
            const sBase = baseText(p.base);
            return row(p.pid, p.name, result && !bGone && sBase ? `${formatResult(result.ms, result.pen, nDp)}, ${sBase}` : sBase, <Score game={game} player={p} bHit={bHit} />, right, bGone && !bOver ? "text-muted" : "", bHit);
          })}
    </ul>
  );
}

interface ActionProps extends GameProps {
  own: Pick<Result, "ms" | "pen"> | undefined;
  sCode: string;
  onJoin: (base: Base | null) => void;
  onStart: () => void;
  onStop: () => void;
  onMore: () => void;
  onAgain: (base: Base | null) => void;
  onBack: () => void;
}

/** One line above the timer: the round and what it is about, "Stop race", or how long the others still wait. */
export function GameBar({ game, sMe, nClockMs, isBusy, onStop }: Pick<ActionProps, "game" | "sMe" | "nClockMs" | "isBusy" | "onStop">) {
  const aMissing = game.st === "solve" ? missing(game).filter((p) => !game.aDone.includes(p.pid)) : [];
  const bWaited = aMissing.length === 1 && aMissing[0]?.pid === sMe && game.nUntil !== null;
  const nUntil = (game.nUntil ?? 0) + nClockMs;
  const bStop = canStop(game, sMe);
  return (
    <div className="flex min-h-11 items-center justify-between gap-2.5">
      <b className="font-semibold">{game.st === "join" ? eventName(game.event) : `Round ${game.nRound}, ${eventName(game.event)}`}</b>
      <span className="flex items-center gap-2.5 text-sm text-muted">
        {bWaited ? <Clock isBusy={isBusy} nEveryMs={500} text={(nNow) => `Others wait, ${Math.max(0, Math.ceil((nUntil - nNow) / 1000))} s`} /> : bStop ? null : goalText(game)}
        {bStop && (
          <button type="button" className={S_LINK} onClick={onStop}>
            Stop race
          </button>
        )}
      </span>
    </div>
  );
}

const S_PILL_BUTTON = "mt-2 min-h-[50px] rounded-[13px] bg-accent px-7 text-[17px] font-semibold text-white disabled:opacity-50";

/** Before the first round: who starts it, the answers to a race, the code of a royale. */
function JoinMiddle({ game, sMe, nClockMs, isBusy, sCode, aInvited, onJoin, onStart, onBack }: ActionProps) {
  const own = useOwnBase(game.event, game.fair);
  const bIn = game.players.some((p) => p.pid === sMe);
  const nMissing = N_MIN_PLAYERS[game.type] - game.players.length;
  const by = game.players.find((p) => p.pid === game.by);
  const start = game.by === sMe && (
    <button type="button" className={S_PILL_BUTTON} disabled={nMissing > 0} onClick={onStart}>
      {nMissing > 0 ? (game.type === "royale" ? "3 people needed" : "Waiting for an answer") : game.type === "royale" ? `Start with ${game.players.length}` : "Start now"}
    </button>
  );
  if (!bIn && isLobby(game)) {
    // Usually this device joins by itself; without solves of the event it has to ask.
    return (
      <Middle sTitle={own.base === undefined ? "Joining..." : "One thing first"}>
        <div className="w-full max-w-sm text-left">{game.fair !== "real" && <BaseField event={game.event} base={own.base} onBase={own.onBase} />}</div>
        <button type="button" className={S_PILL_BUTTON} disabled={!own.bReady} onClick={() => onJoin(game.fair === "real" ? null : (own.base ?? null))}>
          Join
        </button>
      </Middle>
    );
  }
  if (game.type === "royale") {
    return game.by === sMe ? (
      <Middle>
        <p className="text-[15px] text-muted">Friends open Battle royale and type</p>
        <p className="font-mono text-[62px] leading-none font-bold tracking-wider" data-testid="play-big-code">
          {sCode}
        </p>
        {start}
      </Middle>
    ) : (
      <Middle sTitle={`${by?.name ?? "Somebody"} starts the game`}>
        <p className="max-w-[34ch] text-[15px] text-balance text-muted">{`${eventName(game.event)}, ${goalText(game).toLowerCase()}. ${fairText(game.fair)}`}</p>
      </Middle>
    );
  }
  if (isLobby(game)) {
    const aOpen = aInvited.filter((i) => i.answer !== "no").map((i) => i.name);
    const bNobody = nMissing > 0 && aInvited.length > 0 && aOpen.length === 0;
    const sTitle = game.by !== sMe ? `${by?.name ?? "Somebody"} starts the race` : bNobody ? "Nobody can race right now" : aOpen.length > 0 ? `Waiting for ${listNames(aOpen)}` : "Ready";
    return (
      <Middle sTitle={sTitle}>
        <p className="max-w-[34ch] text-[15px] text-balance text-muted">{`${goalText(game)}. ${fairText(game.fair)}`}</p>
        {bNobody ? (
          <button type="button" className={S_LINK} onClick={onBack}>
            Back to the timer
          </button>
        ) : (
          nMissing <= 0 && start
        )}
      </Middle>
    );
  }
  const nUntil = (game.nUntil ?? 0) + nClockMs;
  return (
    <Middle big={<Clock sClassName="font-mono text-[62px] leading-none font-bold" isBusy={isBusy} nEveryMs={250} text={(nNow) => String(Math.max(0, Math.ceil((nUntil - nNow) / 1000)))} />}>
      <p className="max-w-[34ch] text-[15px] text-balance text-muted">{bIn ? fairText(game.fair) : `${by?.name ?? "Somebody"} wants to play again`}</p>
      {start}
      {!bIn && game.aAsked.includes(sMe) && (
        <button type="button" className={S_PILL_BUTTON} disabled={!own.bReady} onClick={() => onJoin(game.fair === "real" ? null : (own.base ?? null))}>
          Join
        </button>
      )}
    </Middle>
  );
}

function resultTitle(game: PgGame, now: Standing, sMe: string): string {
  const aHit = now.aHit.map((s) => (s === sMe ? "You" : (game.players.find((p) => p.pid === s)?.name ?? "")));
  const sNames = listNames(aHit);
  const bPlural = aHit.length > 1 || now.aHit[0] === sMe;
  if (aHit.length === 0) return game.type === "royale" ? "Nobody loses a heart" : "No point this round";
  if (game.type === "race") return `${sNames} ${bPlural ? "win" : "wins"} the round`;
  if (now.players.some((p) => p.pid === now.aHit[0] && p.nOut > 0)) return `${sNames} ${bPlural ? "are" : "is"} out`;
  return `${sNames} ${bPlural ? "lose" : "loses"} a heart`;
}

/** The middle of the screen whenever this player has nothing to solve. */
export function GameMiddle(props: ActionProps) {
  const { game, sMe, own, nDp, onAgain, onMore, onBack } = props;
  const ownBase = useOwnBase(game.event, game.fair);
  if (game.st === "join") return <JoinMiddle {...props} />;
  const now = standing(game);
  const me = now.players.find((p) => p.pid === sMe);
  const mine = game.cur.res[sMe] ?? own;
  const nDeviation = me && mine && game.fair !== "real" ? deviation(me, mine) : null;
  const sMine = nDeviation === null ? "" : `You were ${Math.abs(nDeviation * 100).toFixed(2)}% ${nDeviation < 0 ? "faster" : "slower"} than your ${M_FAIR_SHORT[game.fair]}.`;
  const back = (
    <button type="button" className={S_LINK} onClick={onBack}>
      {game.type === "royale" ? "Leave" : "Back to the timer"}
    </button>
  );
  const line = (s: string) => <p className="max-w-[34ch] text-[15px] text-balance text-muted">{s}</p>;
  if (isOver(game, now)) {
    const winner = now.players.find((p) => p.pid === now.winner);
    const nRounds = game.cur.bDone ? game.nRound : game.nRound - 1;
    const sPoints = game.type === "race" && game.n === 0 && me ? ` You got ${me.nPoints} ${me.nPoints === 1 ? "point" : "points"}.` : "";
    // The own number of the last game is good for the next one, too.
    const base = game.fair === "real" ? null : (ownBase.base ?? me?.base ?? null);
    return (
      <Middle sTitle={!winner ? "It is a draw" : winner.pid === sMe ? "You win" : `${winner.name} wins`}>
        {line(`${nRounds} ${nRounds === 1 ? "round" : "rounds"}, ${game.players.length} people.${sPoints}`)}
        {game.st === "result" && game.nUntil !== null && (
          <p className="text-[15px] text-muted">
            <Clock isBusy={props.isBusy} nEveryMs={250} text={(nNow) => `Final in ${Math.max(0, Math.ceil(((game.nUntil ?? 0) + props.nClockMs - nNow) / 1000))} s`} />
          </p>
        )}
        {game.st === "end" &&
          (game.bStopped && isIn(game, sMe) ? (
            <button type="button" className={S_PILL_BUTTON} onClick={onMore}>
              Keep going
            </button>
          ) : (
            me && (
              <button type="button" className={S_PILL_BUTTON} disabled={game.fair !== "real" && base === null} onClick={() => onAgain(base)}>
                Play again
              </button>
            )
          ))}
        {game.st === "end" && back}
      </Middle>
    );
  }
  if (game.st === "result") {
    return (
      <Middle sTitle={resultTitle(game, now, sMe)}>
        {line(`${sMine} Next round in a moment.`.trim())}
        {!isIn(game, sMe) && back}
      </Middle>
    );
  }
  // The room has not answered yet, or this player only watches.
  if (isIn(game, sMe)) return <Middle sTitle={mine ? formatResult(mine.ms, mine.pen, nDp) : undefined} />;
  return (
    <Middle sTitle={me ? "You are out" : "You are watching"}>
      {line(`${now.players.filter((p) => !p.nOut && !p.bLeft).length} still in. ${game.type === "royale" ? "Stay and see who wins." : "You can go back to the timer and cube on."}`)}
      {back}
    </Middle>
  );
}
