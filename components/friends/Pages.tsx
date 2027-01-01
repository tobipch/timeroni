"use client";
import { useState, type ReactNode } from "react";
import { Modal } from "@/components/Modal";
import { RaceSetup } from "@/components/tools/play/GameOptions";
import { eventName } from "@/lib/play/texts";
import { isHidden } from "@/lib/friends/view";
import { ActivitySheet } from "./ActivitySheet";
import type { FriendsApi, Page } from "./api";
import { ChatSheet, ChatsSheet } from "./ChatSheets";
import { LinkSheet } from "./LinkSheet";
import { AddSheet, AllSheet, InviteSheet, RankingSheet } from "./ListSheets";
import { PersonSheet } from "./PersonSheet";
import { RacesSheet, ResultSheet } from "./RaceSheets";

const M_TITLE: Record<Exclude<Page["id"], "person" | "chat" | "result">, string> = { race: "Start a race", all: "All friends", add: "Add a friend", ranking: "Ranking", activity: "Friends settings", invite: "Invite friends", chats: "Chats", races: "Races", link: "Friends" };

interface Props {
  /** null = nothing known yet. */
  api: FriendsApi | null;
  /** The open sheets, the newest last; closing one goes back to the one before. */
  aPages: readonly Page[];
  sEntered: string | null;
  sOwnName: string;
  sSaid: string | null;
}

/** The sheets over the friends' menu. */
export function Pages({ api, ...props }: Props) {
  return api && <PageSheet api={api} {...props} />;
}

function PageSheet({ api, aPages, sEntered, sOwnName, sSaid }: Props & { api: FriendsApi }) {
  const page = aPages.at(-1) ?? null;
  // The last one stays rendered while it closes.
  const [shown, setShown] = useState<Page | null>(page);
  if (page && page !== shown && JSON.stringify(page) !== JSON.stringify(shown)) setShown(page);
  const { now, name } = api;

  const body = (p: Page): ReactNode => {
    switch (p.id) {
      case "person":
        return <PersonSheet key={p.sId} sId={p.sId} api={api} />;
      case "race": {
        // Who hides the own activity can be asked, but is not among "everyone online".
        const aOthers = now.friends.filter((f) => f.bAsks && (f.bOnline || f.id === p.sId)).map((f) => ({ pid: f.id, name: name(f.id) }));
        return <RaceSetup key={p.sId ?? "all"} aOthers={aOthers} sChallenge={p.sId} event={api.event ?? "333"} onAsk={api.race} />;
      }
      case "all":
        return <AllSheet api={api} />;
      case "add":
        return <AddSheet api={api} />;
      case "ranking":
        return <RankingSheet api={api} />;
      case "activity":
        return <ActivitySheet api={api} sOwnName={sOwnName} />;
      case "invite":
        return <InviteSheet api={api} sEntered={sEntered} />;
      case "chats":
        return <ChatsSheet api={api} />;
      case "chat":
        return <ChatSheet key={p.sId} sId={p.sId} api={api} />;
      case "races":
        return <RacesSheet api={api} />;
      case "result":
        return <ResultSheet race={p.race} api={api} />;
      case "link":
        return <LinkSheet key={p.sCode} sCode={p.sCode} api={api} />;
    }
  };
  const sTitle = !shown ? "Friends" : shown.id === "result" ? `Race in ${eventName(shown.race.event)}` : shown.id === "person" || shown.id === "chat" ? (now.friends.find((f) => f.id === shown.sId)?.name ?? "Gone") : M_TITLE[shown.id];
  const bOnlyYou = shown?.id === "ranking" && (isHidden(now.prefs, now.nNow) || now.prefs?.bNumbers !== true);
  return (
    <Modal bSheet sTitle={sTitle} {...(bOnlyYou ? { sSubtitle: "only you see yours" } : {})} bOpen={page !== null} onClose={api.back}>
      {sSaid && (
        <p className="mb-3 rounded-lg bg-surface-2 px-3 py-2 text-[15px]" role="status">
          {sSaid}
        </p>
      )}
      {shown && body(shown)}
    </Modal>
  );
}
