"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useData } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import type { AskKind, FriendRoom } from "@/lib/friends/protocol";
import type { HeldPb } from "@/lib/friends/heldPbs";
import { isShared, type Sharing } from "@/lib/friends/sharing";
import { closeFriends, connectFriends, getFriendsView, getServerFriendsView, openFriends, restorePanel, setFriendsView, S_WIDE, subscribeFriendsView } from "@/lib/friends/timerLink";
import { shortNames, shownFeed, unreadCount } from "@/lib/friends/view";
import type { PlayIdentity, PlayState } from "@/lib/play/client";
import { foldFeed } from "@/lib/play/feed";
import type { PbClaim } from "@/lib/play/history";
import type { PgGame } from "@/lib/play/protocol";
import { S_TEMPORARY } from "@/lib/play/raceSession";
import { listNames, playProblem } from "@/lib/play/texts";
import { N_NAME_MAX } from "@/lib/prestige/protocol";
import type { EventId } from "@/lib/scramble/events";
import { usePrecision } from "@/lib/settings/settings";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import type { TimerPhase } from "@/lib/timer/machine";
import type { FriendsApi, Page, RaceOptions } from "./api";
import { FriendsBar } from "./FriendsBar";
import { friendsNote } from "./friendsNote";
import { MenuFrame } from "./MenuFrame";
import { Pages } from "./Pages";
import { RaceHost } from "./RaceHost";
import { WeeklyHost } from "./WeeklyHost";
import { enterRace, nameFor, openRoom } from "./rooms";
import { useFriends } from "./useFriends";
import { useHeldPbs } from "./useHeldPbs";
import { useNotice } from "./useNotice";
import { useNumbersUpload } from "./useNumbersUpload";
import { timedEvent, useTimerSolves } from "./useTimerSolves";

const A_AT_REST: readonly TimerPhase[] = ["idle", "stopped", "result"];
/** A new time is in the session a moment after the stop. */
const N_AFTER_SOLVE_MS = 400;
const N_SAID_MS = 6000;
type ToolKind = Exclude<AskKind, "race">;

const subscribeWide = (listener: () => void) => {
  const query = matchMedia(S_WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const isWide = () => matchMedia(S_WIDE).matches;

/** The friends of a signed-in person: their line on the timer, the menu, and races on top of everything. */
export function FriendsHost({ sLink, onLinkDone }: { sLink: string | null; onLinkDone: () => void }) {
  const router = useRouter();
  const { bOpen, bSettings, bPanel: bPanelOn, elSlot, room, weekly } = useSyncExternalStore(subscribeFriendsView, getFriendsView, getServerFriendsView);
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const session = useData().activeSession;
  const nDp = usePrecision();
  const bWide = useSyncExternalStore(subscribeWide, isWide, () => false);
  const event = timedEvent(session);
  const [race, setRace] = useState<{ identity: PlayIdentity; state: PlayState; sSession: string } | null>(null);

  // The own timer: while it is in use nothing changes on the screen.
  const phaseRef = useRef<TimerPhase>("idle");
  const isBusy = useCallback(() => !A_AT_REST.includes(phaseRef.current), []);
  const racePhaseRef = useRef<((phase: TimerPhase) => void) | null>(null);
  const subscribePhase = useCallback((listener: (phase: TimerPhase) => void) => {
    racePhaseRef.current = listener;
    return () => {
      racePhaseRef.current = null;
    };
  }, []);

  const sendRef = useRef<(sId: string, event: EventId, pbs: PbClaim[], solve: HeldPb["solve"]) => void>(() => undefined);
  const isHeldRef = useRef<(sId: string) => boolean>(() => false);
  /** null = not known yet: nothing of a session is told before. */
  const [sharing, setSharing] = useState<Sharing | null>(null);
  const bPrivate = session !== null && !(sharing && isShared(sharing, session.id));
  const [nVersion, setVersion] = useState(0);
  const timer = useTimerSolves((...args) => sendRef.current(...args), (sId) => isHeldRef.current(sId), bPrivate, nVersion);
  const ownRoom: FriendRoom | null = race ? { kind: "race", code: race.state.code } : room;
  const friends = useFriends(
    () => ({ ...timer.doing(), room: ownRoom }),
    () => phaseRef.current === "running" && event !== null && !bPrivate,
  );
  const { now, request, send, setPaused, setWatching, tellNow } = friends;
  const [nPbs, setPbs] = useState(0);
  useNumbersUpload(now, send, isBusy, nPbs);

  // The shared sessions, as the server has them.
  const next = now?.prefs ? { aPrivate: now.prefs.aPrivate, aShared: now.prefs.aShared } : null;
  if (JSON.stringify(sharing) !== JSON.stringify(next)) setSharing(next);

  const ownIds = useRef(new Set<string>());
  const tellPb = ({ id, event: pbEvent, pbs }: Pick<HeldPb, "id" | "event" | "pbs">) => {
    ownIds.current.add(id);
    setPbs((n) => n + 1);
    send({ action: "pb", id, event: pbEvent as "333", pbs });
  };
  const { hold, isHeld } = useHeldPbs(now?.sMe ?? null, sharing, isBusy, tellPb);
  useEffect(() => {
    for (const e of now?.feed ?? []) if (e.k === "pb" && e.pid === now?.sMe) ownIds.current.add(e.id);
    isHeldRef.current = isHeld;
    // A new one waits; a change of one the friends know is told at once.
    sendRef.current = (id, pbEvent, pbs, solve) => (ownIds.current.has(id) ? tellPb({ id, event: pbEvent, pbs }) : hold({ id, event: pbEvent, pbs, solve }));
  });
  const onSolve = useEffectEvent((solve: Solve) => {
    timer.onSolve(solve);
    tellNow(N_AFTER_SOLVE_MS);
  });
  const onPhase = useEffectEvent((phase: TimerPhase) => {
    const before = phaseRef.current;
    phaseRef.current = phase;
    setPaused(isBusy());
    racePhaseRef.current?.(phase);
    if (event && phase === "running") tellNow(0);
    // Ended without a solve (left the timer, a Stackmat set back).
    else if (before === "running" && phase === "idle") tellNow(0);
  });
  useEffect(() => connectFriends({ onPhase: (phase) => onPhase(phase), onSolve: (solve) => onSolve(solve), onPbs: (...args) => sendRef.current(...args, null) }), []);
  useEffect(() => restorePanel(), []);
  // Back on the timer: times may have been added elsewhere.
  const bTimer = elSlot !== null;
  const [bWasTimer, setWasTimer] = useState(bTimer);
  if (bWasTimer !== bTimer) {
    setWasTimer(bTimer);
    if (bTimer) setVersion((n) => n + 1);
  }

  const bPanel = bWide && bTimer && bPanelOn;
  const bMenu = bOpen || bPanel;
  useEffect(() => setWatching(bMenu), [bMenu, setWatching]);
  useEffect(() => {
    if (!bPanel) return;
    document.documentElement.dataset.friendsPanel = "";
    return () => {
      delete document.documentElement.dataset.friendsPanel;
    };
  }, [bPanel]);

  const [aPages, setPages] = useState<Page[]>([]);
  const aOpenPages: Page[] = sLink ? [{ id: "link", sCode: sLink }] : bSettings && now?.prefs ? [{ id: "activity" }] : aPages;
  const [said, setSaid] = useState<{ sText: string; bLineOnly?: boolean } | null>(null);
  useEffect(() => {
    if (!said) return;
    const nTimeout = window.setTimeout(() => setSaid(null), N_SAID_MS);
    return () => window.clearTimeout(nTimeout);
  }, [said]);
  const say = (sText: string) => setSaid({ sText });
  /** The room this person went into: its invitation card is done. */
  const [sEntered, setEntered] = useState<string | null>(null);

  const sOwnName = (account.status === "ready" ? account.user?.name : undefined) ?? "You";
  const sShort = (sOwnName.trim().split(/\s+/)[0] ?? sOwnName).slice(0, N_NAME_MAX);
  const names = useMemo(() => shortNames(now ? [...now.friends, ...now.aRequests, ...now.asked] : []), [now]);
  const name = (sId: string) => (sId === now?.sMe ? "You" : (names.get(sId) ?? "Somebody"));
  const aFeed = useMemo(() => (now ? shownFeed(now.feed, now.sMe, now.friends, (sId) => (sId === now.sMe ? "You" : (names.get(sId) ?? "Somebody"))) : []), [now, names]);

  // Somebody new wants to be friends: told once per visit.
  const [aKnownRequests, setKnownRequests] = useState<string[]>([]);
  const aNewRequests = (now?.aRequests ?? []).filter((r) => !aKnownRequests.includes(r.id));
  if (aNewRequests.length > 0) {
    setKnownRequests([...aKnownRequests, ...aNewRequests.map((r) => r.id)]);
    setSaid({ sText: `${aNewRequests[0]?.name} wants to be friends`, bLineOnly: true });
  }
  // A new message: told once, unless its chat is open. What it says stays in the chat.
  const sOpenChat = aOpenPages.find((p) => p.id === "chat")?.sId;
  const aUnread = now?.chats.filter((c) => c.nUnread > 0 && !c.last.bMine) ?? [];
  const nNewest = Math.max(0, ...aUnread.map((c) => c.last.n));
  const [nToldMessage, setToldMessage] = useState(0);
  if (nNewest > nToldMessage) {
    setToldMessage(nNewest);
    const aTold = aUnread.filter((c) => c.last.n > nToldMessage && c.id !== sOpenChat);
    if (aTold.length > 0) setSaid({ sText: `${listNames(aTold.map((c) => name(c.id)))} wrote to you`, bLineOnly: true });
  }
  const ask = now?.asksIn[0];
  const notice = useNotice(now ? aFeed : null, now?.sMe ?? "", !bTimer || race !== null || weekly !== null || ask !== undefined, bMenu, isBusy);

  const closeSettings = () => setFriendsView({ bSettings: false });
  const closeMenu = () => {
    if (!bSettings) return closeFriends();
    // The menu gives way to the settings once they are known: its own close event must not close them.
    if (!now?.prefs) closeSettings();
  };
  const closeAll = () => {
    setPages([]);
    setFriendsView({ bOpen: false });
  };
  const S_IN_RACE = weekly ? "You are in the Weekly Competition. Leave it first." : "You are in a race. Leave it first.";
  /** A race or the Weekly Competition has the timer. */
  const bTaken = race !== null || weekly !== null;
  const goTo = (kind: ToolKind, sCode: string) => {
    if (bTaken) return say(S_IN_RACE);
    nameFor(kind, sShort);
    setEntered(sCode);
    closeAll();
    router.push(`/tools?tool=${kind}&room=${sCode}`);
  };
  const busyRef = useRef(false);
  const startRace = async (how: { options: RaceOptions } | { sCode: string }, sSession: string) => {
    if (bTaken) return say(S_IN_RACE);
    if (busyRef.current) return;
    busyRef.current = true;
    const result = await enterRace(sShort, how);
    busyRef.current = false;
    if (!result.bOk) return say("sCode" in how && result.code === "room" ? "This race is over." : playProblem(result.code, "A race"));
    if ("options" in how) {
      const { asked, event: raceEvent, fair, n } = how.options;
      void request({ action: "ask", to: asked, kind: "race", code: result.state.code, race: { event: raceEvent as "333", fair, n } });
    }
    closeAll();
    setRace({ identity: result.identity, state: result.state, sSession });
    // The race runs on the timer.
    if (!bTimer) router.push("/");
  };
  const exitRace = (sSay: string | null) => {
    setRace(null);
    // Its solves are in the sessions now.
    setVersion((n) => n + 1);
    if (now?.asksOut.some((a) => a.kind === "race")) send({ action: "unask" });
    if (sSay) say(sSay);
  };

  const api: FriendsApi | null = now && {
    now: { ...now, feed: aFeed },
    request,
    send,
    name,
    aFeed: foldFeed(aFeed),
    session,
    event,
    nDp,
    isBusy,
    open: (page) => setPages((a) => [...a, page]),
    back: () => (sLink ? onLinkDone() : bSettings ? closeSettings() : setPages((a) => a.slice(0, -1))),
    openMenu: openFriends,
    setPrefs: friends.setPrefs,
    race: (options) => void startRace({ options }, options.sSession),
    invite: async (kind, sId, base) => {
      const first = now.asksOut.find((a) => a.kind === kind && a.code !== sEntered);
      let sCode = first?.code;
      if (!sCode) {
        const opened = await openRoom(kind, sShort, event ?? "333", base);
        if (!opened.bOk) return say(playProblem(opened.code, "This"));
        sCode = opened.sCode;
      }
      const result = await request({ action: "ask", to: [sId], kind, code: sCode as "ABCD" });
      if (!result.bOk) say("The invitation was not sent. Try again.");
    },
    goTo,
    answer: (sId, bYes, sSession) => {
      const from = now.asksIn.find((a) => a.id === sId);
      if (bYes && bTaken) return say(S_IN_RACE);
      send({ action: "answer", id: sId, bYes });
      if (!from || !bYes) return;
      if (from.kind === "race") void startRace({ sCode: from.code }, sSession ?? S_TEMPORARY);
      else goTo(from.kind, from.code);
    },
    say,
  };

  const aInvited = race ? (now?.asksOut ?? []).filter((a) => a.kind === "race" && a.code === race.state.code).map((a) => ({ id: a.id, name: name(a.id), answer: a.answer })) : [];
  const sAnswer = said && !said.bLineOnly ? said.sText : null;
  const note = friendsNote({ ask, notice, sAnswer, sNews: said?.sText ?? null, name, nDp });
  return (
    <>
      {race && (
        <RaceHost
          key={race.state.code}
          identity={race.identity}
          initial={race.state}
          aInvited={aInvited}
          sSession={race.sSession}
          elSlot={elSlot}
          isBusy={isBusy}
          subscribePhase={subscribePhase}
          onFriends={openFriends}
          onWon={(game: PgGame, sCode) => send({ action: "win", id: `win-${sCode}-${game.nId}`, event: game.event, nPeople: game.players.length })}
          onExit={exitRace}
        />
      )}
      {weekly && (
        <WeeklyHost
          key={`${weekly.state.nWeek}:${weekly.state.event}`}
          run={weekly}
          elSlot={elSlot}
          subscribePhase={subscribePhase}
          onFriends={openFriends}
          onExit={(sSay) => {
            setFriendsView({ weekly: null });
            if (sSay) say(sSay);
          }}
        />
      )}
      {elSlot &&
        !bTaken &&
        !bPanel &&
        createPortal(
          <FriendsBar nOnline={now ? now.friends.filter((f) => f.bOnline).length : null} nUnread={unreadCount(now?.chats ?? [])} sKey={note.sKey} onOpen={openFriends}>
            {note.content}
          </FriendsBar>,
          elSlot,
        )}
      <MenuFrame api={api} problem={friends.problem} bPanel={bPanel} bOpen={bOpen || (bSettings && !now?.prefs)} sEntered={sEntered} sSaid={sAnswer} onClose={closeMenu} />
      <Pages api={api} aPages={aOpenPages} sEntered={sEntered} sOwnName={sOwnName} sSaid={sAnswer} />
    </>
  );
}
