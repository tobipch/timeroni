"use client";
import { useState } from "react";
import { ChevronRightIcon } from "@/components/Icons";
import { RaceResults } from "@/components/tools/play/RaceResults";
import { loadRaces, type PastRace } from "@/lib/play/raceLog";
import { eventName, fairText, goalText, listNames } from "@/lib/play/texts";
import { messageTime } from "@/lib/friends/view";
import type { FriendsApi } from "./api";
import { PersonRow, S_LIST } from "./parts";

const othersOf = (race: PastRace): string => listNames(race.players.filter((p) => p.pid !== race.sMe).map((p) => p.name));

function outcomeText(race: PastRace): string {
  if (!race.bOver) return "Not finished";
  if (race.winner === null) return "Draw";
  return race.winner === race.sMe ? "You won" : `${race.players.find((p) => p.pid === race.winner)?.name ?? "Somebody"} won`;
}
/** "3 : 1", the own points first. */
function pointsText(race: PastRace): string {
  const me = race.players.find((p) => p.pid === race.sMe);
  return [...(me ? [me] : []), ...race.players.filter((p) => p !== me)].map((p) => p.nPoints).join(" : ");
}

/** The past races of this device, the newest first. */
export function RacesSheet({ api }: { api: FriendsApi }) {
  const [aRaces] = useState(loadRaces);
  const nNow = api.now.nNow + api.now.nClockMs;
  return (
    <div data-testid="friends-races">
      <p className="-mt-2 mb-3 text-[15px] text-muted">{aRaces.length === 0 ? "No races yet. After a race all its times are kept here." : "The races of this device."}</p>
      {aRaces.length > 0 && (
        <ul className={S_LIST} aria-label="Past races">
          {aRaces.map((race) => (
            <PersonRow key={`${race.code}${race.nId}${race.at}`} sName={`${eventName(race.event)} with ${othersOf(race)}`} sText={`${outcomeText(race)}, ${messageTime(race.at, nNow)}`} onOpen={() => api.open({ id: "result", race })}>
              <span className="shrink-0 font-mono text-[17px] whitespace-nowrap">{race.players.length <= 4 ? pointsText(race) : ""}</span>
              <ChevronRightIcon className="shrink-0 text-muted" />
            </PersonRow>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One past race with every round. */
export function ResultSheet({ race, api }: { race: PastRace; api: FriendsApi }) {
  return (
    <div className="flex max-h-[min(calc(94dvh-110px),680px)] flex-col gap-3">
      <p className="-mt-2 text-[15px] text-muted">
        <b className="font-semibold text-fg">{outcomeText(race)}.</b> {goalText({ type: "race", n: race.n })}. {fairText(race.fair)}
      </p>
      <RaceResults race={race} nDp={api.nDp} sBg="bg-(--color-surface)" />
    </div>
  );
}
