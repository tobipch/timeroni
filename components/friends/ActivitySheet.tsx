"use client";
import { useState, type ReactNode } from "react";
import { ChevronDownIcon } from "@/components/Icons";
import { PuzzleIcon, SessionTypeIcon } from "@/components/PuzzleIcon";
import { groupSessions } from "@/components/session/sessionList";
import { Segmented } from "@/components/tools/RoomParts";
import { useData } from "@/lib/data/client";
import type { Session } from "@/lib/db/schema";
import { OPEN_PREFS, type FriendPrefs } from "@/lib/friends/protocol";
import { isShared, shareAll, shareNew, shareSessions, type Sharing } from "@/lib/friends/sharing";
import { isHidden, practiceText } from "@/lib/friends/view";
import { eventName, listNames, pbText } from "@/lib/play/texts";
import { formatMs } from "@/lib/timer/time";
import type { FriendsApi } from "./api";
import { S_LABEL } from "./parts";
import { practiceType } from "./useTimerSolves";

/** On, off, or some of them: then the knob stays in the middle. Follows the checkbox of the `group` around it. */
function Knob() {
  return (
    <span aria-hidden="true" className="pointer-events-none flex h-[30px] w-[50px] shrink-0 items-center rounded-full bg-muted/50 p-[2px] transition-colors group-has-checked:bg-ready group-has-indeterminate:bg-ready/60">
      <span className="h-[26px] w-[26px] rounded-full bg-white shadow transition-transform group-has-checked:translate-x-5 group-has-indeterminate:translate-x-2.5" />
    </span>
  );
}

const S_ROW = "flex min-h-[52px] items-center gap-3 border-t border-muted/20 py-2";
const S_FOCUS = "has-focus-visible:outline-2 has-focus-visible:outline-accent";
const S_COVER = "absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default";

function Switch({ sLabel, sNote, bOn, bDisabled = false, sClassName = "", icon, onChange }: { sLabel: string; sNote?: string; bOn: boolean; bDisabled?: boolean; sClassName?: string; icon?: ReactNode; onChange: (b: boolean) => void }) {
  return (
    <label className={`group relative ${S_ROW} ${S_FOCUS} ${bDisabled ? "text-muted" : ""} ${sClassName}`}>
      <input type="checkbox" role="switch" className={S_COVER} checked={bOn} disabled={bDisabled} onChange={(e) => onChange(e.target.checked)} />
      {icon}
      <span className="min-w-0 flex-1 break-words">
        {sLabel}
        {sNote && <small className="block text-sm text-muted">{sNote}</small>}
      </span>
      <Knob />
    </label>
  );
}

/** Switches several sessions at once; with only some of them on, a tap turns all on. */
function ManySwitch({ sLabel, nOn, nAll, onChange }: { sLabel: string; nOn: number; nAll: number; onChange: (b: boolean) => void }) {
  return (
    <label className={`group relative flex min-h-11 items-center ${S_FOCUS}`}>
      <input
        type="checkbox"
        aria-label={sLabel}
        className={S_COVER}
        checked={nOn === nAll}
        ref={(el) => {
          if (el) el.indeterminate = nOn > 0 && nOn < nAll;
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
      <Knob />
    </label>
  );
}

const groupName = (first: Session): string => (first.type === "playground" ? "Playground" : eventName(first.event));
const countText = (nOn: number, nAll: number): string => (nAll === 1 ? (nOn === 1 ? "Shared" : "Not shared") : nOn === nAll ? `All ${nAll} shared` : nOn === 0 ? `None of ${nAll} shared` : `${nOn} of ${nAll} shared`);

/** The sessions of one event behind one switch; a tap on the name shows them one by one. */
function SessionGroup({ aGroup, sharing, onShare }: { aGroup: readonly Session[]; sharing: Sharing; onShare: (aIds: string[], bOn: boolean) => void }) {
  const [bOpen, setOpen] = useState(false);
  const first = aGroup[0];
  if (!first) return null;
  const sName = groupName(first);
  const icon = <span className="flex w-6 shrink-0 justify-center">{first.type === "playground" ? <SessionTypeIcon type="playground" nSize={20} /> : <PuzzleIcon event={first.event} nSize={20} />}</span>;
  if (aGroup.length === 1) return <Switch sLabel={first.name} {...(first.name === sName ? {} : { sNote: sName })} icon={icon} bOn={isShared(sharing, first.id)} onChange={(b) => onShare([first.id], b)} />;
  const nOn = aGroup.filter((s) => isShared(sharing, s.id)).length;
  return (
    <div role="group" aria-label={sName}>
      <div className={S_ROW}>
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={bOpen} onClick={() => setOpen(!bOpen)}>
          {icon}
          <span className="min-w-0 flex-1">
            {sName} <small className="block text-sm text-muted">{countText(nOn, aGroup.length)}</small>
          </span>
          <ChevronDownIcon className={`shrink-0 text-muted transition-transform ${bOpen ? "rotate-180" : ""}`} />
        </button>
        <ManySwitch sLabel={`All ${sName} sessions`} nOn={nOn} nAll={aGroup.length} onChange={(b) => onShare(aGroup.map((s) => s.id), b)} />
      </div>
      {bOpen && aGroup.map((s) => <Switch key={s.id} sLabel={s.name} sClassName="ml-9" bOn={isShared(sharing, s.id)} onChange={(b) => onShare([s.id], b)} />)}
    </div>
  );
}

/** Which sessions friends know about: all at once, per event, or one by one. */
function SessionsPart({ prefs, set }: { prefs: FriendPrefs; set: (patch: Partial<FriendPrefs>) => void }) {
  const { sessions } = useData();
  const aTimed = sessions.filter((s) => s.type !== "timeronly");
  const aAll = aTimed.map((s) => s.id);
  const nOn = aAll.filter((s) => isShared(prefs, s)).length;
  const bNew = prefs.aShared === null;
  return (
    <section aria-label="Sessions" data-testid="friends-sessions">
      <p className={S_LABEL}>Sessions friends know about</p>
      <div className="border-b border-muted/20">
        <div className={S_ROW}>
          <span className="flex-1">
            <b className="font-semibold">All sessions</b>
            <small className="block text-sm text-muted">{countText(nOn, aAll.length)}</small>
          </span>
          <ManySwitch sLabel="All sessions" nOn={nOn + Number(bNew)} nAll={aAll.length + 1} onChange={(b) => set(shareAll(aAll, b))} />
        </div>
        {groupSessions(aTimed).map((aGroup) => (
          <SessionGroup key={aGroup[0]?.id} aGroup={aGroup} sharing={prefs} onShare={(aIds, bOn) => set(shareSessions(prefs, aAll, aIds, bOn))} />
        ))}
        <Switch sLabel="New sessions" sNote={bNew ? "Shared as soon as you create them" : "Private until you turn them on here"} bOn={bNew} onChange={(b) => set(shareNew(prefs, aAll, b))} />
      </div>
      <p className="mt-2 text-sm text-muted">Nothing from a private session is shared, its PBs and averages neither.</p>
    </section>
  );
}

/** Midnight of this device. */
function endOfDay(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

const S_SWITCHES = "border-b border-muted/20";

/** What friends may see, and what one of them sees right now. */
export function ActivitySheet({ api, sOwnName }: { api: FriendsApi; sOwnName: string }) {
  const { now, name, setPrefs } = api;
  const prefs = now.prefs ?? { ...OPEN_PREFS, hide: "on" as const };
  const nLocal = now.nNow + now.nClockMs;
  const bHidden = isHidden(prefs, now.nNow);
  const set = (patch: Partial<FriendPrefs>) => setPrefs({ ...prefs, ...patch });
  const friend = now.friends.find((f) => !f.bBlind);
  const aBlind = now.friends.filter((f) => f.bBlind).map((f) => name(f.id));
  const pb = api.aFeed.filter((i) => i.k === "pb" && i.pid === now.sMe).at(-1);
  const bPrivate = api.session !== null && !isShared(prefs, api.session.id);
  const sState = bHidden || !prefs.bOnline ? (bHidden ? "Activity hidden" : "Not online") : prefs.bSolving && api.event && !bPrivate ? `Online, ${practiceText(api.event, { type: practiceType(api.session) })}` : "Online";
  return (
    <div data-testid="friends-activity">
      <div className="flex">
        <Segmented
          sLabel="Your activity"
          aOptions={[
            ["", "Visible"],
            ["day", "Hidden today"],
            ["on", "Hidden"],
          ]}
          value={bHidden ? prefs.hide : ""}
          onPick={(hide) => set({ hide, nUntil: hide === "day" ? endOfDay() + (now.nNow - nLocal) : null })}
          sClassName="bg-surface-2 [&_button]:h-11"
        />
      </div>
      <p className={S_LABEL}>What {friend ? name(friend.id) : "a friend"} sees of you now</p>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-1 rounded-[14px] bg-surface-2 px-3.5 py-3 text-sm [&_dd]:text-right">
        <dt className="text-[17px] font-semibold text-fg">{sOwnName}</dt>
        <dd className="text-muted">{sState}</dd>
        <dt className="text-muted">Newest PB</dt>
        <dd className="text-muted">{bHidden || !prefs.bPbs ? "not shared" : pb?.k === "pb" ? `${pbText(pb.event, pb.pbs.slice(0, 1))} ${formatMs(pb.pbs[0]?.ms ?? 0, api.nDp)}` : "none yet"}</dd>
        <dt className="text-muted">Averages</dt>
        <dd className="text-muted">{bHidden || !prefs.bNumbers ? "not in the ranking" : "in the ranking"}</dd>
      </dl>
      {bHidden ? (
        <p className="mt-3 text-sm text-muted">You still see your friends, and can play with them and write to each other. They see only your name. In a race the others see your times of that race.</p>
      ) : (
        <>
          <p className={S_LABEL}>What friends see</p>
          <div className={S_SWITCHES}>
            <Switch sLabel="When I am online" bOn={prefs.bOnline} onChange={(bOnline) => set({ bOnline })} />
            <Switch sLabel="What I am solving" bOn={prefs.bSolving && prefs.bOnline} bDisabled={!prefs.bOnline} onChange={(bSolving) => set({ bSolving })} />
            <Switch sLabel="My PBs" bOn={prefs.bPbs} onChange={(bPbs) => set({ bPbs })} />
            <Switch sLabel="My averages" sNote="For the ranking and to compare" bOn={prefs.bNumbers} onChange={(bNumbers) => set({ bNumbers })} />
          </div>
        </>
      )}
      <p className={S_LABEL}>Playing together</p>
      <div className={S_SWITCHES}>
        <Switch sLabel="Friends may invite and challenge me" sNote="Never during a solve" bOn={prefs.bAsks} onChange={(bAsks) => set({ bAsks })} />
      </div>
      {aBlind.length > 0 && <p className="mt-3 text-sm text-muted">Hidden from {listNames(aBlind)} at all times.</p>}
      {!bHidden && <SessionsPart prefs={prefs} set={set} />}
    </div>
  );
}

/** The first time: nothing is shared before this person says so. */
export function FirstChoice({ onPick }: { onPick: (prefs: FriendPrefs) => void }) {
  const option = (sTitle: string, sText: string, prefs: FriendPrefs) => (
    <button type="button" className="min-h-[68px] rounded-[13px] bg-surface-2 px-4 py-2.5 text-left" onClick={() => onPick(prefs)}>
      <b className="block text-[17px] font-semibold">{sTitle}</b>
      <small className="text-sm text-muted">{sText}</small>
    </button>
  );
  return (
    <div className="flex flex-col gap-2" data-testid="friends-first">
      <h3 className="text-xl leading-tight font-bold">What may your friends see?</h3>
      <p className="mb-2 text-[15px] text-muted">Nothing is shared before you choose. You can change it at any time.</p>
      {option("Share my activity", "When you are online, your PBs and averages", OPEN_PREFS)}
      {option("Keep it hidden", "Friends see your name, can write to you and challenge you", { ...OPEN_PREFS, hide: "on" })}
      <p className="mt-2 text-sm text-muted">Only people you accept as friends. Never everyone.</p>
    </div>
  );
}
