"use client";
import { ChevronRightIcon, CloseIcon } from "@/components/Icons";
import { Feed } from "@/components/tools/play/Feed";
import { RunningTime, S_LINK } from "@/components/tools/play/parts";
import { SolveIn, useSolveIn } from "@/components/tools/play/SolveIn";
import type { Ask, Friend } from "@/lib/friends/protocol";
import { agoText, asksText, isHidden, M_KIND_NAME, onlineFriends, practiceName, unreadCount } from "@/lib/friends/view";
import { S_FLAME } from "@/lib/play/protocol";
import { eventName, fairText, goalText } from "@/lib/play/texts";
import { formatResult } from "@/lib/timer/time";
import type { FriendsApi } from "./api";
import { Badge, Bars } from "./parts";

const S_TOP_BUTTON = "min-h-11 flex-1 rounded-xl bg-surface-2 px-3 text-[15px] font-semibold disabled:text-muted";

/** Somebody challenges or invites this person: the only place where it is answered. */
function AskCard({ ask, api }: { ask: Ask; api: FriendsApi }) {
  const { race } = ask;
  const bRace = ask.kind === "race";
  const { sSession, pick } = useSolveIn(race?.event ?? "333");
  return (
    <section className="flex shrink-0 flex-col gap-1 rounded-[14px] bg-accent p-3.5 text-white" role="alert" data-testid="friends-ask">
      <h3 className="text-[19px] leading-tight font-bold">{`${api.name(ask.id)} ${bRace ? "challenges" : "invites"} you`}</h3>
      <p className="mb-2 text-[15px]">{race ? `${eventName(race.event)}, ${goalText({ type: "race", n: race.n }).toLowerCase()}. ${fairText(race.fair)}` : `To a ${M_KIND_NAME[ask.kind]}.`}</p>
      {race && (
        <label className="mb-1.5 flex min-h-12 items-center gap-3 rounded-[10px] bg-black/20 pl-3.5">
          <span className="shrink-0 text-[15px]">Solve in</span>
          <SolveIn event={race.event} sSession={sSession} onPick={pick} sClassName="min-h-12 min-w-0 flex-1 truncate bg-transparent pr-3 text-right font-semibold [&>option]:text-black" />
        </label>
      )}
      <div className="flex gap-1.5">
        <button type="button" className="min-h-12 flex-1 rounded-[10px] bg-white font-semibold text-[#223a86]" onClick={() => api.answer(ask.id, true, sSession)}>
          {bRace ? "Accept" : "Join"}
        </button>
        <button type="button" className="min-h-12 flex-1 rounded-[10px] bg-black/20 font-semibold" onClick={() => api.answer(ask.id, false)}>
          Not now
        </button>
      </div>
    </section>
  );
}

/** Whom this person invited, and the way in. */
export function AskedCard({ api, sEntered }: { api: FriendsApi; sEntered: string | null }) {
  const aAsks = api.now.asksOut;
  const first = aAsks[0];
  if (!first || first.kind === "race" || first.code === sEntered) return null;
  const { kind, code } = first;
  return (
    <section className="flex shrink-0 items-center gap-2 rounded-[14px] bg-surface-2 py-2 pr-1 pl-3.5" aria-label="Your invitation" data-testid="friends-asked">
      <p className="min-w-0 flex-1 leading-tight">
        <b className="block font-semibold">{M_KIND_NAME[kind]}</b>
        <small className="text-sm text-muted" role="status">
          {asksText(aAsks, api.name)}
        </small>
      </p>
      <button type="button" className="min-h-11 rounded-xl bg-accent px-4 text-[15px] font-semibold text-white" onClick={() => api.goTo(kind, code)}>
        Go in
      </button>
      <button type="button" className="grid h-11 w-11 shrink-0 place-items-center text-muted" aria-label="Take the invitation back" onClick={() => api.send({ action: "unask" })}>
        <CloseIcon />
      </button>
    </section>
  );
}

function OnlineRow({ friend, api }: { friend: Friend; api: FriendsApi }) {
  const { now, nDp, isBusy, open } = api;
  const { doing } = friend;
  const sName = api.name(friend.id);
  const room = doing?.room;
  const sPractice = room ? null : practiceName(doing);
  const last = doing?.log.at(-1);
  if (room && room.kind !== "race") {
    const { kind, code } = room;
    return (
      <li className="flex items-center gap-2.5">
        <button type="button" className="min-h-[52px] min-w-0 flex-1 truncate text-left" onClick={() => open({ id: "person", sId: friend.id })}>
          <b className="font-semibold">{sName}</b> <span className="ml-1 text-sm text-muted">{M_KIND_NAME[kind]}</span>
        </button>
        <button type="button" className="min-h-10 rounded-xl bg-accent px-4 text-[15px] font-semibold text-white" aria-label={`Join ${sName}`} onClick={() => api.goTo(kind, code)}>
          Join
        </button>
      </li>
    );
  }
  return (
    <li>
      <button type="button" className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_70px_86px] items-center gap-2.5 py-0.5 text-left" onClick={() => open({ id: "person", sId: friend.id })}>
        <span className="min-w-0">
          <span className="block truncate">
            <b className="font-semibold">{sName}</b> <span className="ml-1 text-sm text-muted">{doing?.event ? eventName(doing.event) : ""}</span>
          </span>
          {/* On a line of its own, so that a long name never hides it. */}
          {sPractice && <span className="block text-sm leading-tight break-words text-muted">{sPractice}</span>}
        </span>
        <span>{!room && doing && doing.log.length > 0 && <Bars log={doing.log} />}</span>
        <span className="text-right text-sm whitespace-nowrap text-muted">
          {room ? (
            "in a race"
          ) : friend.nStartedAt !== null ? (
            <RunningTime nSince={friend.nStartedAt + now.nClockMs} isBusy={isBusy} sClassName="text-[19px]" />
          ) : last ? (
            <span className="font-mono text-[19px] text-fg">{formatResult(last.ms, last.pen, nDp)}</span>
          ) : (
            "online"
          )}
        </span>
      </button>
    </li>
  );
}

/** The friends' menu: who is online and what they solve, PBs and won races, and the ways to play together. */
export function Menu({ api, sEntered }: { api: FriendsApi; sEntered: string | null }) {
  const { now, open, send } = api;
  const aOnline = onlineFriends(now.friends);
  const bFriends = now.friends.length > 0;
  const ask = now.asksIn[0];
  const nUnread = unreadCount(now.chats);
  const nLocal = now.nNow + now.nClockMs;
  const bPbsShown = now.prefs?.bPbs === true && !isHidden(now.prefs, nLocal);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="friends-menu">
      <div className="flex shrink-0 gap-2">
        <button type="button" className={S_TOP_BUTTON} disabled={!bFriends} onClick={() => open({ id: "invite" })}>
          Invite
        </button>
        <button type="button" className={S_TOP_BUTTON} disabled={aOnline.length === 0} onClick={() => open({ id: "race", sId: null })}>
          Start a race
        </button>
      </div>
      {isHidden(now.prefs, now.nNow) && (
        <button type="button" className="flex min-h-11 w-full shrink-0 items-center justify-between gap-2 rounded-xl border border-muted/30 px-3.5 py-2 text-left text-[15px]" onClick={() => open({ id: "activity" })}>
          <span>
            <b className="font-semibold">You are hidden.</b> <span className="text-muted">Friends see only your name.</span>
          </span>
          <ChevronRightIcon className="shrink-0 text-muted" />
        </button>
      )}
      {ask && <AskCard ask={ask} api={api} />}
      <AskedCard api={api} sEntered={sEntered} />
      {bFriends ? (
        <>
          <div className="max-h-[40%] min-h-11 shrink-0 overflow-y-auto overscroll-contain border-y border-muted/20">
            {aOnline.length === 0 ? (
              <p className="py-3 text-[15px] text-muted">Nobody is online right now.</p>
            ) : (
              <ul className="[&>li]:border-t [&>li]:border-muted/20 [&>li:first-child]:border-t-0" aria-label="Online" data-testid="friends-online">
                {aOnline.map((f) => (
                  <OnlineRow key={f.id} friend={f} api={api} />
                ))}
              </ul>
            )}
          </div>
          <div className="flex min-h-[180px] flex-1 flex-col">
            <Feed
              aLog={api.now.feed}
              sMe={now.sMe}
              nDp={api.nDp}
              ago={(item) => agoText(now.mAt.get(item.n) ?? now.nNow, now.nNow)}
              ownNote={(item) => (
                <small className="flex items-center gap-1 text-sm text-muted">
                  {bPbsShown ? "Your friends see this" : "Only you see this"}
                  {bPbsShown && item.k === "pb" && (
                    <button type="button" className="min-h-11 px-2 font-medium text-accent-text" onClick={() => send({ action: "pb", id: item.id, event: item.event as "333", pbs: [] })}>
                      Hide
                    </button>
                  )}
                </small>
              )}
              onReact={(id, bFlame) => send({ action: "react", id, word: bFlame ? S_FLAME : null })}
            />
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
          <p className="text-xl font-bold">No friends here yet</p>
          <p className="max-w-[34ch] text-[15px] text-balance text-muted">Add them with their WCA ID or send them your link. Then you see what they solve, their PBs, and can race them.</p>
          <button type="button" className="mt-2 min-h-[50px] rounded-[13px] bg-accent px-7 text-[17px] font-semibold text-white" onClick={() => open({ id: "add" })}>
            Add a friend
          </button>
        </div>
      )}
      <div className="flex shrink-0 justify-between">
        <button type="button" className={`${S_LINK} disabled:text-muted`} disabled={!bFriends} onClick={() => open({ id: "ranking" })}>
          Ranking
        </button>
        <button type="button" className={S_LINK} onClick={() => open({ id: "races" })}>
          Races
        </button>
        <button type="button" className={`${S_LINK} inline-flex items-center gap-1.5 disabled:text-muted`} disabled={!bFriends} onClick={() => open({ id: "chats" })}>
          Chats
          {nUnread > 0 && <Badge n={nUnread} />}
        </button>
        <button type="button" className={`${S_LINK} inline-flex items-center gap-1.5`} onClick={() => open({ id: "all" })}>
          All friends
          {now.aRequests.length > 0 && <Badge n={now.aRequests.length} sWhat={now.aRequests.length === 1 ? "request" : "requests"} />}
        </button>
      </div>
    </div>
  );
}
