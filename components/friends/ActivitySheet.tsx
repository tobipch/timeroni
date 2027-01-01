"use client";
import { useState } from "react";
import { Segmented } from "@/components/tools/RoomParts";
import { S_LINK } from "@/components/tools/play/parts";
import { useData } from "@/lib/data/client";
import { OPEN_PREFS, type FriendPrefs } from "@/lib/friends/protocol";
import { isHidden } from "@/lib/friends/view";
import { eventName, listNames, pbText } from "@/lib/play/texts";
import { formatMs } from "@/lib/timer/time";
import type { FriendsApi } from "./api";
import { S_LABEL } from "./parts";

function Switch({ sLabel, sNote, bOn, bDisabled = false, onChange }: { sLabel: string; sNote?: string; bOn: boolean; bDisabled?: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className={`group relative flex min-h-[52px] items-center gap-3 border-t border-muted/20 py-2 last:border-b has-focus-visible:outline-2 has-focus-visible:outline-accent ${bDisabled ? "text-muted" : ""}`}>
      <input type="checkbox" role="switch" className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default" checked={bOn} disabled={bDisabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="flex-1">
        {sLabel}
        {sNote && <small className="block text-sm text-muted">{sNote}</small>}
      </span>
      <span aria-hidden="true" className="flex h-[30px] w-[50px] shrink-0 items-center rounded-full bg-muted/50 p-[2px] transition-colors group-has-checked:bg-ready">
        <span className="h-[26px] w-[26px] rounded-full bg-white shadow transition-transform group-has-checked:translate-x-5" />
      </span>
    </label>
  );
}

/** Midnight of this device. */
function endOfDay(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

const A_SESSIONS_SHOWN = 6;

/** What friends may see, and what one of them sees right now. */
export function ActivitySheet({ api, sOwnName }: { api: FriendsApi; sOwnName: string }) {
  const { now, name, setPrefs } = api;
  const { sessions } = useData();
  const [bAll, setAll] = useState(false);
  const prefs = now.prefs ?? { ...OPEN_PREFS, hide: "on" as const };
  const nLocal = now.nNow + now.nClockMs;
  const bHidden = isHidden(prefs, now.nNow);
  const set = (patch: Partial<FriendPrefs>) => setPrefs({ ...prefs, ...patch });
  const aTimed = sessions.filter((s) => s.type !== "timeronly");
  const friend = now.friends.find((f) => !f.bBlind);
  const aBlind = now.friends.filter((f) => f.bBlind).map((f) => name(f.id));
  const pb = api.aFeed.filter((i) => i.k === "pb" && i.pid === now.sMe).at(-1);
  const bPrivate = api.session !== null && prefs.aPrivate.includes(api.session.id);
  const sState = bHidden || !prefs.bOnline ? (bHidden ? "Activity hidden" : "Not online") : prefs.bSolving && api.event && !bPrivate ? `Online, ${eventName(api.event)}` : "Online";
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
        <p className="mt-3 text-sm text-muted">You still see your friends and can play with them. They see only your name. In a race the others see your times of that race.</p>
      ) : (
        <>
          <p className={S_LABEL}>Share only some of it</p>
          <div>
            <Switch sLabel="When I am online" bOn={prefs.bOnline} onChange={(bOnline) => set({ bOnline })} />
            <Switch sLabel="What I am solving" bOn={prefs.bSolving && prefs.bOnline} bDisabled={!prefs.bOnline} onChange={(bSolving) => set({ bSolving })} />
            <Switch sLabel="My PBs" bOn={prefs.bPbs} onChange={(bPbs) => set({ bPbs })} />
            <Switch sLabel="My averages" sNote="For the ranking and to compare" bOn={prefs.bNumbers} onChange={(bNumbers) => set({ bNumbers })} />
          </div>
          <p className={S_LABEL}>Sessions friends know about</p>
          <div>
            {(bAll ? aTimed : aTimed.slice(0, A_SESSIONS_SHOWN)).map((s) => {
              const bOn = !prefs.aPrivate.includes(s.id);
              return <Switch key={s.id} sLabel={s.name} {...(bOn ? {} : { sNote: "Stays private, its PBs too" })} bOn={bOn} onChange={(b) => set({ aPrivate: b ? prefs.aPrivate.filter((x) => x !== s.id) : [...prefs.aPrivate, s.id] })} />;
            })}
          </div>
          {!bAll && aTimed.length > A_SESSIONS_SHOWN && (
            <button type="button" className={S_LINK} onClick={() => setAll(true)}>
              All {aTimed.length} sessions
            </button>
          )}
        </>
      )}
      <p className={S_LABEL}>Playing together</p>
      <div>
        <Switch sLabel="Friends may invite and challenge me" sNote="Never during a solve" bOn={prefs.bAsks} onChange={(bAsks) => set({ bAsks })} />
      </div>
      {aBlind.length > 0 && <p className="mt-3 text-sm text-muted">Hidden from {listNames(aBlind)} at all times.</p>}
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
      {option("Keep it hidden", "Friends see your name and can challenge you", { ...OPEN_PREFS, hide: "on" })}
      <p className="mt-2 text-sm text-muted">Only people you accept as friends. Never everyone.</p>
    </div>
  );
}
