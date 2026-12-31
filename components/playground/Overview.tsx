"use client";
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { InviteSheet } from "@/components/tools/battle/InviteSheet";
import { Feed } from "@/components/tools/play/Feed";
import { RaceSetup } from "@/components/tools/play/GameOptions";
import { Offer } from "@/components/tools/play/Notices";
import { S_LINK } from "@/components/tools/play/parts";
import { PeopleList, WhoSheet } from "@/components/tools/play/People";
import type { usePlayRoom } from "@/components/tools/play/usePlayRoom";
import type { Session } from "@/lib/db/schema";
import { isIn } from "@/lib/play/game";
import type { PgGame } from "@/lib/play/protocol";
import { eventName } from "@/lib/play/texts";
import { requestRedo } from "@/lib/scramble/redo";
import { usePrecision } from "@/lib/settings/settings";
import { roomEvent, type Dare } from "./useTimerSolves";

type Sheet = { id: "who"; sPid: string } | { id: "race"; sPid: string | null };

interface Props {
  room: ReturnType<typeof usePlayRoom>;
  sMe: string;
  session: Session | null;
  /** Somebody asks for a race. */
  offer: PgGame | null;
  /** The column beside the timer (wide screens) instead of a sheet. */
  bPanel: boolean;
  bOpen: boolean;
  isBusy: () => boolean;
  /** The next solve is on somebody else's scramble. */
  onDare: (dare: Dare) => void;
  onClose: () => void;
  onLeave: () => void;
}

/** Who is here and what they solve, messages and PBs, races: the only place where something is answered. */
export function Overview({ room, sMe, session, offer, bPanel, bOpen, isBusy, onDare, onClose, onLeave }: Props) {
  const { state, send } = room;
  const { game, members, nClockMs } = state;
  const nDp = usePrecision();
  const aOthers = members.filter((m) => m.pid !== sMe && m.bActive);
  const bGame = game !== null && game.st !== "end";
  const event = roomEvent(session);
  const [bInvite, setInvite] = useState(false);
  const [sheet, setOpenSheet] = useState<Sheet | null>(null);
  // The last one stays rendered while it closes.
  const [shown, setShown] = useState<Sheet | null>(null);
  const setSheet = (next: Sheet | null) => {
    setOpenSheet(next);
    if (next) setShown(next);
  };
  const person = shown?.id === "who" ? members.find((m) => m.pid === shown.sPid) : undefined;

  const tryScramble = () => {
    const last = person?.log.at(-1);
    if (!person?.sScramble || !last || !session) return;
    onDare({ pid: person.pid, id: last.id, sScramble: person.sScramble });
    requestRedo(session.id, person.sScramble);
    setSheet(null);
    onClose();
  };

  const content = (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="pg-overview">
      <div className="flex shrink-0 gap-2">
        <button type="button" className="min-h-11 flex-1 rounded-xl bg-surface-2 px-3 text-[15px] font-semibold" onClick={() => setInvite(true)}>
          Invite <span className="ml-1 font-mono text-muted" data-testid="play-code">{state.code}</span>
        </button>
        <button type="button" className="min-h-11 flex-1 rounded-xl bg-surface-2 px-3 text-[15px] font-semibold disabled:text-muted" disabled={aOthers.length === 0 || bGame} onClick={() => setSheet({ id: "race", sPid: null })}>
          {bGame ? "A race is on" : "Start a race"}
        </button>
      </div>
      {offer && <Offer game={offer} onAnswer={(bYes, base) => send({ action: "answer", nId: offer.nId, bYes, base })} />}
      <div className="max-h-[40%] min-h-16 overflow-y-auto overscroll-contain">
        <PeopleList aOthers={aOthers} aRacing={new Set(game && bGame && game.st !== "join" ? members.filter((m) => isIn(game, m.pid)).map((m) => m.pid) : [])} nClockMs={nClockMs} nDp={nDp} isBusy={isBusy} onPick={(sPid) => setSheet({ id: "who", sPid })} />
      </div>
      <div className="flex min-h-[232px] flex-1 flex-col">
        <Feed aLog={state.rounds} sMe={sMe} nDp={nDp} onSay={room.say} onReact={(id, word) => send({ action: "react", id, word })} />
      </div>
      <button type="button" className={`${S_LINK} shrink-0 self-center`} onClick={onLeave}>
        Leave the room
      </button>
    </div>
  );

  return (
    <>
      {bPanel ? (
        <aside className="pg-panel" aria-label="Playground">
          <h2 className="mb-3 shrink-0 text-[19px] font-semibold">Playground</h2>
          {content}
        </aside>
      ) : (
        <Modal bSheet sTitle="Playground" bOpen={bOpen} onClose={onClose}>
          <div className="flex h-[min(76dvh,680px)] flex-col">{bOpen && content}</div>
        </Modal>
      )}
      <InviteSheet sCode={state.code} tool={{ id: "playground", sName: "Playground" }} bOpen={bInvite} onClose={() => setInvite(false)} />
      <Modal bSheet sTitle={shown?.id === "who" ? (person?.name ?? "Gone") : "Start a race"} bOpen={sheet !== null} onClose={() => setSheet(null)}>
        {shown?.id === "who" && person && (
          <WhoSheet
            key={person.pid}
            person={person}
            nDp={nDp}
            bCanChallenge={!bGame}
            sTryIn={person.event && person.event !== event ? eventName(person.event) : null}
            onChallenge={() => setSheet({ id: "race", sPid: person.pid })}
            onTry={tryScramble}
            onRemove={() => {
              send({ action: "leave", target: person.pid });
              setSheet(null);
            }}
          />
        )}
        {shown?.id === "who" && !person && <p className="text-muted">Not in the room any more.</p>}
        {shown?.id === "race" && (
          <RaceSetup
            key={shown.sPid ?? "all"}
            aOthers={aOthers}
            sChallenge={shown.sPid}
            event={event ?? "333"}
            onAsk={(options) => {
              room.race(options);
              setSheet(null);
            }}
          />
        )}
      </Modal>
    </>
  );
}
