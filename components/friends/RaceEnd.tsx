"use client";
import { useState } from "react";
import { BaseField, useOwnBase } from "@/components/tools/play/GameOptions";
import { GameRows, type GameProps } from "@/components/tools/play/GameView";
import { Clock, S_BIG_BUTTON, S_LINK } from "@/components/tools/play/parts";
import { RaceResults } from "@/components/tools/play/RaceResults";
import { canStop, isIn, isLobby, type Base, type Result } from "@/lib/play/game";
import type { PgGame } from "@/lib/play/protocol";
import { raceResult, type PastRace } from "@/lib/play/raceLog";
import { fairText, goalText } from "@/lib/play/texts";
import type { useRaceSession } from "./useRaceSession";
import { S_QUIET_BUTTON } from "./parts";

const S_SURFACE = "bg-(--color-surface)";
/** The list and the table scroll inside the sheet, the buttons below stay. */
const S_SHEET = "flex max-h-[calc(94dvh-110px)] flex-col gap-3";

interface PeopleProps extends GameProps {
  own: Pick<Result, "ms" | "pen"> | undefined;
  sCode: string;
  onStart: () => void;
  onStop: () => void;
  onLeave: () => void;
  onFriends: () => void;
}

/** Everybody in the race and every round so far, and the way out (a tap on the scoreboard, or a swipe up). */
export function PeopleSheet({ sCode, onStart, onStop, onLeave, onFriends, ...list }: PeopleProps) {
  const { game, sMe, nDp } = list;
  const [bLeaving, setLeaving] = useState(false);
  const race = raceResult(game, sCode, sMe, 0);
  const bStop = canStop(game, sMe);
  return (
    <div className={S_SHEET} data-testid="race-people">
      <p className="-mt-2 text-[15px] text-muted">{`${goalText(game)}. ${fairText(game.fair)}`}</p>
      <div className="min-h-[104px] overflow-y-auto">
        <GameRows {...list} />
      </div>
      {race && <RaceResults race={race} nDp={nDp} sBg={S_SURFACE} />}
      <div className="flex shrink-0 flex-col gap-2">
        {isLobby(game) && game.by === sMe && game.players.length >= 2 && (
          <button type="button" className={S_BIG_BUTTON} onClick={onStart}>
            Start now
          </button>
        )}
        {bStop && (
          <button type="button" className={S_BIG_BUTTON} onClick={onStop}>
            Stop race
          </button>
        )}
        {bLeaving && <p className="text-[15px] text-muted">{game.st === "join" ? "The others can still race." : "The others race on without you. Your solves stay in your session."}</p>}
        <div className="flex gap-2">
          <button type="button" className={`${S_QUIET_BUTTON} ${bLeaving ? "!bg-holding text-white" : ""}`} onClick={() => (bLeaving ? onLeave() : setLeaving(true))}>
            {bLeaving ? "Leave now" : "Leave race"}
          </button>
          {bLeaving ? (
            <button type="button" className={S_QUIET_BUTTON} onClick={() => setLeaving(false)}>
              Stay
            </button>
          ) : (
            <button type="button" className={S_QUIET_BUTTON} onClick={onFriends}>
              Friends
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** What happens with the solves of a temporary session. No answer: it stays. */
export function TemporaryQuestion({ session, sFrom = "from this race", onProblem }: { session: ReturnType<typeof useRaceSession>; sFrom?: string; onProblem: () => void }) {
  const [sDone, setDone] = useState<string | null>(null);
  const [bBusy, setBusy] = useState(false);
  const { temp, moveTo } = session;
  if (sDone) {
    return (
      <p className="text-[15px] text-muted" role="status">
        {sDone}
      </p>
    );
  }
  if (!temp) return null;
  const run = async (what: () => Promise<boolean>, sText: string) => {
    setBusy(true);
    if (await what()) setDone(sText);
    else onProblem();
    setBusy(false);
  };
  return (
    <section className="flex flex-col gap-1.5" aria-labelledby="race-solves" data-testid="race-temporary">
      <h3 id="race-solves" className="font-semibold">{temp.nSolves === 1 ? `Your solve ${sFrom}` : `Your ${temp.nSolves} solves ${sFrom}`}</h3>
      {moveTo && (
        <button type="button" className={S_QUIET_BUTTON} disabled={bBusy} onClick={() => void run(session.move, `Moved to ${moveTo.name}.`)}>
          <span className="block truncate">Move to {moveTo.name}</span>
        </button>
      )}
      <div className="flex gap-1.5">
        <button
          type="button"
          className={S_QUIET_BUTTON}
          disabled={bBusy}
          onClick={() => {
            session.keep();
            setDone("Kept as a session.");
          }}
        >
          Keep as session
        </button>
        <button type="button" className={S_QUIET_BUTTON} disabled={bBusy} onClick={() => void run(session.trash, "Moved to the trash.")}>
          Trash
        </button>
      </div>
    </section>
  );
}

interface EndProps {
  /** The results; null: left before the first round was done. */
  result: PastRace | null;
  /** The finished race, null when it was left. */
  over: PgGame | null;
  /** What the room does now: the same race, or the question for another one. */
  game: PgGame | null;
  /** Somebody else is still in the room. */
  bOthers: boolean;
  sMe: string;
  nDp: GameProps["nDp"];
  nClockMs: number;
  isBusy: () => boolean;
  session: ReturnType<typeof useRaceSession>;
  onMore: () => void;
  onAgain: (base: Base | null) => void;
  onJoin: (base: Base | null) => void;
  onProblem: () => void;
}

/** After the race: every round of everybody, once more, and the solves of a temporary session. */
export function EndSheet({ result, over, game, bOthers, sMe, nDp, nClockMs, isBusy, session, onMore, onAgain, onJoin, onProblem }: EndProps) {
  const ownBase = useOwnBase(over?.event ?? "333", over?.fair ?? "real");
  // The own number of the last race is good for the next one, too.
  const base = over?.fair === "real" ? null : (ownBase.base ?? over?.players.find((p) => p.pid === sMe)?.base ?? null);
  const bNoBase = over?.fair !== "real" && base === null;
  const nUntil = (game?.nUntil ?? 0) + nClockMs;
  const left = (sText: string) => <Clock isBusy={isBusy} nEveryMs={250} text={(nNow) => `${sText}, ${Math.max(0, Math.ceil((nUntil - nNow) / 1000))} s`} />;
  const next = () => {
    if (!over) return null;
    if (!bOthers) return <p className="text-center text-[15px] text-muted">The others have left.</p>;
    if (game?.nId === over.nId) {
      return over.bStopped && isIn(over, sMe) ? (
        <button type="button" className={S_BIG_BUTTON} onClick={onMore}>
          Keep going
        </button>
      ) : (
        <button type="button" className={S_BIG_BUTTON} disabled={bNoBase} onClick={() => onAgain(base)}>
          Play again
        </button>
      );
    }
    if (game?.st !== "join") return <p className="text-center text-[15px] text-muted">{game ? "The others race on." : "Nobody wanted to play again."}</p>;
    const sBy = game.players.find((p) => p.pid === game.by)?.name ?? "Somebody";
    if (game.players.some((p) => p.pid === sMe)) return <p className="text-center text-[15px] text-muted">{left("Waiting for the others")}</p>;
    return (
      <>
        <p className="text-center text-[15px] text-muted">{left(`${sBy} wants to play again`)}</p>
        <button type="button" className={S_BIG_BUTTON} disabled={bNoBase} onClick={() => onJoin(base)}>
          Join
        </button>
      </>
    );
  };
  return (
    <div className={S_SHEET} data-testid="race-end">
      {result && <RaceResults race={result} nDp={nDp} sBg={S_SURFACE} />}
      <div className="flex shrink-0 flex-col gap-3">
        {next()}
        <TemporaryQuestion session={session} onProblem={onProblem} />
      </div>
    </div>
  );
}

/** Without enough solves the own number for a fair race has to be typed. */
export function NumberSheet({ game, own, onJoin }: { game: PgGame; own: ReturnType<typeof useOwnBase>; onJoin: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <BaseField event={game.event} base={own.base} onBase={own.onBase} />
      <button type="button" className={S_BIG_BUTTON} disabled={!own.bReady} onClick={onJoin}>
        Join
      </button>
    </div>
  );
}

/** A session that does not fit was opened in the middle of the race. */
export function StraySheet({ sName, sEvent, sWhat = "race", onBack, onLeave }: { sName: string; sEvent: string; sWhat?: string; onBack: () => void; onLeave: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">{`The ${sWhat} needs a normal ${sEvent} session with WCA scrambles. "${sName}" is not one.`}</p>
      <button type="button" className={S_BIG_BUTTON} onClick={onBack}>
        Back to the {sWhat}
      </button>
      <button type="button" className={`${S_LINK} self-center`} onClick={onLeave}>
        Leave the {sWhat}
      </button>
    </div>
  );
}
