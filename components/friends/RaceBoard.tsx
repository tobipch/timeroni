"use client";
import { RunningTime } from "@/components/tools/play/parts";
import type { Invited } from "@/components/tools/play/GameView";
import { ordered, standing, type Player, type Result } from "@/lib/play/game";
import type { PgGame, PgMember } from "@/lib/play/protocol";
import { formatResult, type TimePrecision } from "@/lib/timer/time";

interface Props {
  game: PgGame;
  members: readonly PgMember[];
  sMe: string;
  own: Pick<Result, "ms" | "pen"> | undefined;
  aInvited: readonly Invited[];
  nDp: TimePrecision;
  nClockMs: number;
  isBusy: () => boolean;
  /** The first round has not begun: nobody has to scramble yet. */
  bCounting: boolean;
  onOpen: () => void;
}

/** More people than this: the own field, the best of the others, somebody who is still solving, and the rest in one. */
const N_FIELDS = 4;

/**
 * The scoreboard over the timer, in the place of the friends' line (user decision 2027-01-01, variant C): a field per
 * person with the points and the time of the round. A tap opens everybody and every round.
 */
export function RaceBoard({ game, members, sMe, own, aInvited, nDp, nClockMs, isBusy, bCounting, onOpen }: Props) {
  const now = standing(game);
  const bJoin = game.st === "join";
  const bOver = game.st === "end" || (game.st === "result" && now.bOver);
  const resultOf = (p: Player) => game.cur.res[p.pid] ?? (p.pid === sMe ? own : undefined);
  const isOpen = (p: Player) => game.st === "solve" && !p.nOut && !p.bLeft && !resultOf(p) && !game.aDone.includes(p.pid);

  const statusOf = (p: Player) => {
    if (bJoin) return p.pid === sMe ? "ready" : "is in";
    if (bOver && p.pid === now.winner) return p.pid === sMe ? "win" : "wins";
    if (p.bLeft || p.nOut) return "left";
    const result = resultOf(p);
    if (result) return formatResult(result.ms, result.pen, nDp);
    if (game.st !== "solve" || bCounting) return "";
    if (!isOpen(p)) return "done";
    if (p.pid === sMe) return "your turn";
    const nStart = members.find((m) => m.pid === p.pid)?.nStartedAt ?? null;
    return nStart === null ? "scrambles" : <RunningTime nSince={nStart + nClockMs} isBusy={isBusy} />;
  };

  const aPlayers = [...now.players].sort((a, b) => Number(b.pid === sMe) - Number(a.pid === sMe));
  const nAll = aPlayers.length + aInvited.length;
  const bMany = nAll > N_FIELDS;
  const aRest = aPlayers.filter((p) => p.pid !== sMe);
  const best = ordered({ ...game, st: "solve" }, now).find((p) => p.pid !== sMe);
  // Who is waited for is worth a field; else the next one.
  const third = aRest.find((p) => p !== best && p.pid !== best?.pid && isOpen(p)) ?? aRest.find((p) => p.pid !== best?.pid);
  const aShown = bMany ? aPlayers.filter((p) => p.pid === sMe || p.pid === best?.pid || p.pid === third?.pid) : aPlayers;
  const aShownInvited = bMany ? [] : aInvited;
  const nHidden = nAll - aShown.length - aShownInvited.length;
  const nHiddenOpen = aPlayers.filter((p) => !aShown.includes(p) && isOpen(p)).length;
  return (
    <button type="button" className="race-board" onClick={onOpen} data-testid="race-board">
      {aShown.map((p) => (
        <span key={p.pid} className="race-field" data-won={now.aHit.includes(p.pid) || (bOver && p.pid === now.winner) || undefined}>
          <span className="flex items-baseline gap-1">
            <b className="min-w-0 flex-1 truncate">{p.pid === sMe ? "You" : p.name}</b>
            {!bJoin && <b className="race-points">{p.nPoints}</b>}
          </span>
          <small className="block h-4 truncate">{statusOf(p)}</small>
        </span>
      ))}
      {aShownInvited.map((i) => (
        <span key={i.id} className="race-field">
          <b className="block truncate">{i.name}</b>
          <small className="block h-4 truncate">{i.answer === "no" ? "not now" : i.answer === "yes" ? "coming" : "asked"}</small>
        </span>
      ))}
      {nHidden > 0 && (
        <span className="race-field">
          <b className="block">+{nHidden}</b>
          <small className="block h-4 truncate">{nHiddenOpen > 0 ? `${nHiddenOpen} open` : ""}</small>
        </span>
      )}
      <span className="sr-only">, open the race</span>
    </button>
  );
}
