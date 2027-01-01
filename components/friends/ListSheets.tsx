"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRightIcon, CloseIcon } from "@/components/Icons";
import { Segmented } from "@/components/tools/RoomParts";
import { S_FIELD, S_LINK } from "@/components/tools/play/parts";
import { useBase } from "@/components/tools/play/useEventHistory";
import { OPEN_PREFS, type AskKind, type NumberKind } from "@/lib/friends/protocol";
import { M_KIND_NAME, stateText } from "@/lib/friends/view";
import { listNames } from "@/lib/play/texts";
import { A_TIMED_EVENTS } from "@/lib/scramble/events";
import type { FriendsApi } from "./api";
import { AskedCard } from "./Menu";
import { useOwnNumbers } from "./ownNumbers";
import { A_NUMBER_OPTIONS, numberText } from "./PersonSheet";
import { Chips, PersonRow, S_LABEL, S_LIST, S_QUIET_BUTTON, S_ROW_BUTTON } from "./parts";

/** Everyone, and who wants to be a friend. */
export function AllSheet({ api }: { api: FriendsApi }) {
  const { now, name, open, send } = api;
  const aOnline = now.friends.filter((f) => f.bOnline);
  const aRest = now.friends.filter((f) => !f.bOnline).sort((a, b) => (b.nSeenAt ?? 0) - (a.nSeenAt ?? 0));
  const list = (sTitle: string, aOf: typeof now.friends) =>
    aOf.length > 0 && (
      <section>
        <p className={S_LABEL}>
          {sTitle}, {aOf.length}
        </p>
        <ul className={S_LIST}>
          {aOf.map((f) => (
            <PersonRow key={f.id} sName={name(f.id)} sText={stateText(f, now.nNow)} onOpen={() => open({ id: "person", sId: f.id })}>
              <ChevronRightIcon className="shrink-0 text-muted" />
            </PersonRow>
          ))}
        </ul>
      </section>
    );
  return (
    <div data-testid="friends-all">
      {now.aRequests.length > 0 && (
        <ul className={S_LIST}>
          {now.aRequests.map((r) => (
            <PersonRow key={r.id} sName={r.name} sText="Wants to be friends">
              <button type="button" className={`${S_ROW_BUTTON} bg-accent text-white`} onClick={() => send({ action: "accept", id: r.id, bYes: true })}>
                Accept
              </button>
              <button type="button" className="grid h-11 w-11 shrink-0 place-items-center text-muted" aria-label={`Ignore the request from ${r.name}`} onClick={() => send({ action: "accept", id: r.id, bYes: false })}>
                <CloseIcon />
              </button>
            </PersonRow>
          ))}
        </ul>
      )}
      {list("Online", aOnline)}
      {list(aOnline.length > 0 ? "Everyone else" : "Friends", aRest)}
      {now.asked.length > 0 && (
        <section>
          <p className={S_LABEL}>You asked</p>
          <ul className={S_LIST}>
            {now.asked.map((r) => (
              <PersonRow key={r.id} sName={r.name} sText="No answer yet">
                <button type="button" className={`${S_ROW_BUTTON} bg-surface-2`} aria-label={`Take the request to ${r.name} back`} onClick={() => send({ action: "remove", id: r.id })}>
                  Take back
                </button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}
      <button type="button" className={`${S_QUIET_BUTTON} mt-4`} onClick={() => open({ id: "add" })}>
        Add a friend
      </button>
    </div>
  );
}

/** By WCA ID, or with the own link. */
export function AddSheet({ api }: { api: FriendsApi }) {
  const [sId, setId] = useState("");
  const [sStatus, setStatus] = useState<string | null>(null);
  const [bBusy, setBusy] = useState(false);
  const sUrl = `${window.location.origin}/?friend=${api.now.sCode}`;
  const onAsk = async (e: FormEvent) => {
    e.preventDefault();
    const wcaId = sId.trim().toUpperCase();
    if (!/^\d{4}[A-Z]{4}\d{2}$/.test(wcaId)) return setStatus("A WCA ID looks like 2019MUST01.");
    setBusy(true);
    const nBefore = api.now.friends.length;
    const result = await api.request({ action: "add", wcaId });
    setBusy(false);
    if (!result.bOk) return setStatus(result.code === "full" ? "Your list is full." : result.code === "rate" ? "Too many requests. Try again in an hour." : "No connection. Try again.");
    setId("");
    // Whether somebody uses Timeroni is not told to everybody.
    setStatus(result.state.friends.length > nBefore ? "You are friends now." : `Sent. If ${wcaId} uses Timeroni, they see your request.`);
  };
  const onLink = async () => {
    try {
      if (typeof navigator.share === "function") await navigator.share({ title: "Timeroni", text: "Be my friend on Timeroni", url: sUrl });
      else {
        await navigator.clipboard.writeText(sUrl);
        setStatus("Link copied.");
      }
    } catch (cause: unknown) {
      // Closing the share sheet rejects with AbortError: nothing to report.
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setStatus(`That did not work: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  };
  return (
    <div data-testid="friends-add">
      <p className="-mt-2 mb-3 text-[15px] text-muted">Both need to be signed in with WCA.</p>
      <form className="flex gap-2" onSubmit={(e) => void onAsk(e)}>
        <input className={`${S_FIELD} uppercase placeholder:normal-case`} maxLength={10} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="WCA ID" aria-label="WCA ID" value={sId} onChange={(e) => setId(e.target.value)} />
        <button type="submit" disabled={bBusy} className="h-12 rounded-xl bg-accent px-6 font-semibold text-white disabled:opacity-60">
          Ask
        </button>
      </form>
      <p className={S_LABEL}>Or send them your link</p>
      <button type="button" className={S_QUIET_BUTTON} onClick={() => void onLink()}>
        {typeof navigator.share === "function" ? "Send my friend link" : "Copy my friend link"}
      </button>
      <p className="mt-2 text-sm text-muted">Whoever opens it is your friend at once, so give it to people you know.</p>
      <p className="mt-3 min-h-6 text-[15px]" role="status">
        {sStatus}
      </p>
    </div>
  );
}

const M_NUMBER_NOTE: Record<NumberKind, string> = { single: "PB singles.", ao5: "PB averages of 5.", month: "Mean of all solves of the last 30 days.", official: "Official averages from the WCA." };

export function RankingSheet({ api }: { api: FriendsApi }) {
  const { now, name, nDp, request } = api;
  const [event, setEvent] = useState<string>(api.event ?? "333");
  const [kind, setKind] = useState<NumberKind>("ao5");
  const mine = useOwnNumbers(now.prefs ?? OPEN_PREFS);
  useEffect(() => {
    void request({ action: "ranking" });
  }, [request]);
  const aAll = [{ id: now.sMe, numbers: mine }, ...now.friends.filter((f) => !f.bHidden).map((f) => ({ id: f.id, numbers: now.numbers?.[f.id] ?? null }))];
  const aEvents = A_TIMED_EVENTS.filter((e) => e.id === event || aAll.some((p) => p.numbers?.events[e.id as "333"]));
  const aRows = aAll
    .map((p) => ({ id: p.id, ...numberText(p.numbers, event, kind, nDp) }))
    .filter((p): p is typeof p & { nMs: number } => p.nMs !== null)
    .sort((a, b) => a.nMs - b.nMs);
  const nMine = aRows.find((p) => p.id === now.sMe)?.nMs;
  const aPrivate = now.friends.filter((f) => f.bHidden || (now.numbers && !now.numbers[f.id])).map((f) => name(f.id));
  return (
    <div data-testid="friends-ranking">
      <Chips sLabel="Event" aOptions={aEvents.map((e) => [e.id, e.name] as const)} value={event} onPick={setEvent} />
      <div className="mt-3 flex">
        <Segmented sLabel="Ranked by" aOptions={A_NUMBER_OPTIONS} value={kind} onPick={setKind} sClassName="bg-surface-2 [&_button]:h-10" />
      </div>
      <ol className={`my-3 ${S_LIST}`}>
        {aRows.length === 0 && <li className="py-4 text-[15px] text-muted">{mine && now.numbers ? "Nobody has a time here yet." : "Reading the times..."}</li>}
        {aRows.map((p, i) => {
          const bMe = p.id === now.sMe;
          const nDiff = nMine === undefined ? 0 : p.nMs - nMine;
          return (
            <li key={p.id} className="grid min-h-[54px] grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2.5 py-1.5">
              <span className="font-mono text-muted">{i + 1}</span>
              <b className={`truncate font-semibold ${bMe ? "text-accent-text" : ""}`}>{name(p.id)}</b>
              <span className="text-right">
                <span className={`font-mono text-[19px] ${bMe ? "text-accent-text" : ""}`}>{p.sText}</span>
                {!bMe && nMine !== undefined && nDiff !== 0 && (
                  <small className="block text-sm text-muted">
                    {numberText({ events: { 333: { single: null, ao5: null, month: null, official: null, [kind]: Math.abs(nDiff) } }, aWeek: [] }, "333", kind, nDp).sText} {nDiff < 0 ? "faster" : "slower"} than you
                  </small>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-muted">
        {M_NUMBER_NOTE[kind]}
        {aPrivate.length > 0 && ` Not shared by ${listNames(aPrivate)}.`}
      </p>
    </div>
  );
}

const A_KINDS: readonly (readonly [Exclude<AskKind, "race">, string])[] = [
  ["royale", M_KIND_NAME.royale],
  ["battle", M_KIND_NAME.battle],
  ["prestige", M_KIND_NAME.prestige],
];

/** Friends into a room, one tap per person: nobody types a code. */
export function InviteSheet({ api, sEntered }: { api: FriendsApi; sEntered: string | null }) {
  const { now, name } = api;
  const first = now.asksOut.find((a) => a.kind !== "race" && a.code !== sEntered);
  const [picked, setKind] = useState<Exclude<AskKind, "race"> | null>(null);
  const kind = picked ?? (first && first.kind !== "race" ? first.kind : "royale");
  const mAnswers = new Map(now.asksOut.filter((a) => a.kind === kind && a.code !== sEntered).map((a) => [a.id, a.answer]));
  // A Battle royale counts against the own mean when there is one.
  const base = useBase(api.event ?? "333", "month");
  const busyRef = useRef(false);
  const [sBusy, setBusy] = useState<string | null>(null);
  const onInvite = async (sId: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(sId);
    await api.invite(kind, sId, base ?? null);
    busyRef.current = false;
    setBusy(null);
  };
  // Who hides the own activity may be there, too; who is known to be away would find it too late.
  const aThere = now.friends.filter((f) => f.bAsks && (f.bOnline || f.bHidden || f.nSeenAt === null));
  return (
    <div data-testid="friends-invite">
      <p className="-mt-2 mb-3 text-[15px] text-muted">Friends walk straight in, nobody types a code.</p>
      <Chips sLabel="To what" aOptions={A_KINDS} value={kind} onPick={setKind} />
      <div className="mt-3 flex flex-col gap-3">
        <AskedCard api={api} sEntered={sEntered} />
        {aThere.length === 0 ? (
          <p className="text-[15px] text-muted">Nobody is online right now.</p>
        ) : (
          <ul className={S_LIST}>
            {aThere.map((f) => {
              const answer = mAnswers.get(f.id);
              const sName = name(f.id);
              return (
                <PersonRow key={f.id} sName={sName} sText={answer === "yes" ? "Is in" : answer === "no" ? "Not now" : answer === "" ? "Sees it after the solve" : stateText(f, now.nNow)}>
                  {answer === undefined ? (
                    <button type="button" className={`${S_ROW_BUTTON} bg-surface-2 text-accent-text disabled:opacity-60`} disabled={sBusy !== null || base === undefined} aria-label={`Invite ${sName}`} onClick={() => void onInvite(f.id)}>
                      {sBusy === f.id ? "Inviting" : "Invite"}
                    </button>
                  ) : (
                    <button type="button" className={`${S_LINK} px-3 text-muted`} aria-label={`Take the invitation to ${sName} back`} onClick={() => api.send({ action: "unask", id: f.id })}>
                      Take back
                    </button>
                  )}
                </PersonRow>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
