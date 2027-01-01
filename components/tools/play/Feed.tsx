"use client";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Segmented } from "@/components/tools/RoomParts";
import { foldFeed, type FeedItem } from "@/lib/play/feed";
import { A_REACTIONS, N_MESSAGE_MAX, type FeedEntry } from "@/lib/play/protocol";
import { listNames, pbText } from "@/lib/play/texts";
import { formatMs, type TimePrecision } from "@/lib/timer/time";
import { S_FIELD } from "./parts";

const nameOf = (who: { pid: string; name: string }, sMe: string): string => (who.pid === sMe ? "You" : who.name);

/** "Nice: Mia and Tim, Wow: You" */
function reactionsText(item: FeedItem, sMe: string): string {
  const mNames = new Map<string, string[]>();
  for (const r of item.aReactions) mNames.set(r.word, [...(mNames.get(r.word) ?? []), nameOf(r, sMe)]);
  return [...mNames].map(([sWord, aNames]) => `${sWord}: ${listNames(aNames)}`).join(" \u00b7 ");
}

const pbValue = (item: Extract<FeedItem, { k: "pb" }>, nDp: TimePrecision): string => formatMs(item.pbs[0]?.ms ?? 0, nDp);

function Line({ item, sMe, nDp }: { item: FeedItem; sMe: string; nDp: TimePrecision }) {
  const who = <b className="font-semibold">{nameOf(item, sMe)}</b>;
  if (item.k === "sys") return <span className="text-muted">{`${nameOf(item, sMe)} ${item.text}`}</span>;
  if (item.k === "pb")
    return (
      <>
        {who} <span className="text-pb-text">{`PB ${pbText(item.event, item.pbs)}`}</span> <span className="font-mono text-pb-text">{pbValue(item, nDp)}</span>
      </>
    );
  return (
    <>
      {item.name && who} {item.text}
    </>
  );
}

/** The newest entry in one line (phones; the rest opens with a tap). */
export function FeedTicker({ aLog, sMe, nDp }: { aLog: readonly FeedEntry[]; sMe: string; nDp: TimePrecision }) {
  const last = foldFeed(aLog).at(-1);
  return <span className="min-w-0 flex-1 truncate text-left">{last ? <Line item={last} sMe={sMe} nDp={nDp} /> : "Say something"}</span>;
}

type React = (sId: string, word: (typeof A_REACTIONS)[number] | null) => void;

/** One tap on the newest PB of somebody else; a second one takes it back. */
function Reactions({ item, sMe, onReact }: { item: FeedItem & { id: string }; sMe: string; onReact: React }) {
  const sMine = item.aReactions.find((r) => r.pid === sMe)?.word;
  return (
    <span className="mt-1.5 flex gap-1.5">
      {A_REACTIONS.map((word) => (
        <button key={word} type="button" aria-pressed={sMine === word} className={`min-h-11 rounded-xl px-4 text-[15px] font-semibold ${sMine === word ? "bg-fg text-bg" : "bg-surface-2"}`} onClick={() => onReact(item.id, sMine === word ? null : word)}>
          {word}
        </button>
      ))}
    </span>
  );
}

interface FeedProps {
  aLog: readonly FeedEntry[];
  sMe: string;
  nDp: TimePrecision;
  /** When it was (the friends' feed goes back for weeks). */
  ago?: (item: FeedItem) => string;
  /** Below an own PB. */
  ownNote?: (item: FeedItem & { id: string }) => ReactNode;
  onSay: (sText: string) => void;
  onReact: React;
}

/** Messages, PBs, who came and went. */
export function Feed({ aLog, sMe, nDp, ago, ownNote, onSay, onReact }: FeedProps) {
  const [show, setShow] = useState<"all" | "pb">("all");
  const [sText, setText] = useState("");
  const elList = useRef<HTMLUListElement>(null);
  const aItems = foldFeed(aLog);
  const aPbs = aItems.filter((i) => i.k === "pb");
  const aShown = show === "pb" ? aPbs : aItems;
  const sReactTo = aPbs.filter((i) => i.pid !== sMe).at(-1)?.id;
  const nLast = aShown.at(-1)?.n;
  useLayoutEffect(() => {
    const el = elList.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [nLast, show]);
  // Opened in a sheet it has no height yet at first; a screen keyboard makes it lower.
  useEffect(() => {
    const el = elList.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const s = sText.trim();
    if (!s) return;
    onSay(s);
    setText("");
    setShow("all");
    // On wide screens the timer stands beside it: Space is for the timer again.
    if (matchMedia("(pointer: fine)").matches) (document.activeElement as HTMLElement | null)?.blur();
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5" data-testid="play-feed">
      <div className="flex shrink-0">
        <Segmented
          sLabel="Show"
          aOptions={[
            ["all", "Everything"],
            ["pb", `PBs (${aPbs.length})`],
          ]}
          value={show}
          onPick={setShow}
          sClassName="bg-surface-2 [&_button]:h-10"
        />
      </div>
      <ul ref={elList} className="flex min-h-28 flex-1 flex-col overflow-y-auto overscroll-contain leading-snug break-words" tabIndex={0} aria-label="What happens">
        {aShown.length === 0 && <li className="mt-auto py-1.5 text-sm text-muted">{show === "pb" || !ago ? "No PBs yet." : "Nothing happened yet."}</li>}
        {aShown.map((item) => (
          <li key={item.k === "sys" ? `sys${item.n}` : item.id} className={`first:mt-auto ${item.k === "pb" ? "border-y border-muted/20 py-2 [&+.pb-entry]:border-t-0 pb-entry" : item.k === "sys" ? "py-1 text-sm" : "py-1.5"}`}>
            {item.k === "pb" ? (
              <>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0">
                    <b className="font-semibold">{nameOf(item, sMe)}</b> <span className="text-muted">
                      PB {pbText(item.event, item.pbs)}
                      {ago && `, ${ago(item)}`}
                    </span>
                  </span>
                  <span className="font-mono text-[22px] font-bold text-pb-text">{pbValue(item, nDp)}</span>
                </span>
                {item.aReactions.length > 0 && <small className="text-sm text-muted">{reactionsText(item, sMe)}</small>}
                {item.pid === sMe && ownNote?.(item)}
                {item.id === sReactTo && <Reactions item={item} sMe={sMe} onReact={onReact} />}
              </>
            ) : (
              <Line item={item} sMe={sMe} nDp={nDp} />
            )}
          </li>
        ))}
      </ul>
      <form className="flex shrink-0 gap-2" onSubmit={onSubmit}>
        <input className={S_FIELD} maxLength={N_MESSAGE_MAX} autoComplete="off" placeholder="Say something" aria-label="Message" value={sText} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="h-12 rounded-xl bg-accent px-5 font-semibold text-white">
          Send
        </button>
      </form>
    </div>
  );
}
