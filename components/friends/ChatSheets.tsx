"use client";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRightIcon } from "@/components/Icons";
import { S_FIELD } from "@/components/tools/play/parts";
import { N_MESSAGE_MAX, type ChatMessage, type FriendsState } from "@/lib/friends/protocol";
import { messageTime } from "@/lib/friends/view";
import { newPlayId } from "@/lib/play/client";
import type { FriendsApi } from "./api";
import { Badge, PersonRow, S_LABEL, S_LIST } from "./parts";

/** With whom this person writes, and everybody else to start with. */
export function ChatsSheet({ api }: { api: FriendsApi }) {
  const { now, name, open } = api;
  const aRest = now.friends.filter((f) => !now.chats.some((c) => c.id === f.id));
  return (
    <div data-testid="friends-chats">
      <p className="-mt-2 mb-3 text-[15px] text-muted">Only you and the friend see a chat.</p>
      {now.chats.length > 0 && (
        <ul className={S_LIST} aria-label="Your chats">
          {now.chats.map(({ id, last, nUnread }) => (
            <PersonRow key={id} sName={name(id)} sText={`${last.bMine ? "You: " : ""}${last.text}`} onOpen={() => open({ id: "chat", sId: id })}>
              <span className="shrink-0 text-sm text-muted">{messageTime(last.at + now.nClockMs, now.nNow + now.nClockMs)}</span>
              {nUnread > 0 && <Badge n={nUnread} />}
            </PersonRow>
          ))}
        </ul>
      )}
      {aRest.length > 0 && (
        <section>
          <p className={S_LABEL}>Write to</p>
          <ul className={S_LIST}>
            {aRest.map((f) => (
              <PersonRow key={f.id} sName={name(f.id)} sText="No messages yet" onOpen={() => open({ id: "chat", sId: f.id })}>
                <ChevronRightIcon className="shrink-0 text-muted" />
              </PersonRow>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const N_RETRY_MS = 5000;

/** The chat with one friend. It is read again when the poll tells of a newer message. */
export function ChatSheet({ sId, api }: { sId: string; api: FriendsApi }) {
  const { now, request } = api;
  const [aMessages, setMessages] = useState<ChatMessage[] | null>(null);
  const [sText, setText] = useState("");
  const [sProblem, setProblem] = useState<string | null>(null);
  const [bBusy, setBusy] = useState(false);
  const [nTry, setTry] = useState(0);
  const elList = useRef<HTMLUListElement>(null);
  /** Kept until it is sent: the same message again is stored once. */
  const idRef = useRef<{ id: string; sText: string } | null>(null);
  const nNewest = now.chats.find((c) => c.id === sId)?.last.n ?? 0;
  const nShown = aMessages?.at(-1)?.n ?? 0;
  const bWanted = aMessages === null || nNewest > nShown;
  const show = (state: FriendsState) => {
    const aNext = state.messages;
    // An answer that was overtaken brings nothing back.
    if (aNext) setMessages((aOld) => ((aNext.at(-1)?.n ?? 0) >= (aOld?.at(-1)?.n ?? 0) ? aNext : aOld));
  };
  useEffect(() => {
    if (!bWanted) return;
    let bGone = false;
    let nTimeout = 0;
    void request({ action: "chat", id: sId }).then((result) => {
      if (bGone) return;
      if (result.bOk) return show(result.state);
      nTimeout = window.setTimeout(() => setTry((n) => n + 1), N_RETRY_MS);
    });
    return () => {
      bGone = true;
      window.clearTimeout(nTimeout);
    };
  }, [bWanted, nNewest, nTry, request, sId]);
  useLayoutEffect(() => {
    const el = elList.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [nShown]);
  // In a sheet that opens it has no height yet; a screen keyboard makes it lower.
  useEffect(() => {
    const el = elList.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  if (!now.friends.some((f) => f.id === sId)) return <p className="text-muted">Not in your list any more.</p>;
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const s = sText.trim();
    if (!s || bBusy) return;
    if (idRef.current?.sText !== s) idRef.current = { id: newPlayId(), sText: s };
    setBusy(true);
    const result = await request({ action: "say", id: idRef.current.id, to: sId, text: s });
    setBusy(false);
    if (!result.bOk) return setProblem(result.code === "rate" ? "Too many messages. Try again in a minute." : "Not sent. Try again.");
    idRef.current = null;
    setProblem(null);
    // What was typed meanwhile stays.
    setText((sNow) => (sNow.trim() === s ? "" : sNow));
    show(result.state);
  };
  return (
    <div className="flex h-[min(70dvh,560px)] flex-col gap-2.5" data-testid="friends-chat">
      <ul ref={elList} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain" tabIndex={0} aria-label="Messages" aria-live="polite">
        {aMessages?.length === 0 && <li className="my-auto text-center text-[15px] text-muted">No messages yet. Only {api.name(sId)} and you see this chat. Messages are deleted after 30 days.</li>}
        {aMessages === null && <li className="my-auto text-center text-[15px] text-muted">Loading...</li>}
        {aMessages?.map((m) => (
          <li key={m.n} className={`flex max-w-[82%] flex-col first:mt-auto ${m.bMine ? "items-end self-end" : "items-start self-start"}`}>
            <span className={`max-w-full rounded-2xl px-3.5 py-2 leading-snug [overflow-wrap:anywhere] ${m.bMine ? "bg-accent text-white" : "bg-surface-2"}`}>
              <span className="sr-only">{m.bMine ? "You: " : `${api.name(sId)}: `}</span>
              {m.text}
            </span>
            <small className="px-1 text-xs text-muted">{messageTime(m.at + now.nClockMs, now.nNow + now.nClockMs)}</small>
          </li>
        ))}
      </ul>
      {sProblem && (
        <p className="shrink-0 text-[15px] text-holding" role="alert">
          {sProblem}
        </p>
      )}
      <form className="flex shrink-0 gap-2" onSubmit={(e) => void onSubmit(e)}>
        <input className={S_FIELD} maxLength={N_MESSAGE_MAX} autoComplete="off" enterKeyHint="send" placeholder="Message" aria-label="Message" value={sText} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={bBusy} className="h-12 rounded-xl bg-accent px-5 font-semibold text-white disabled:opacity-60">
          Send
        </button>
      </form>
    </div>
  );
}
