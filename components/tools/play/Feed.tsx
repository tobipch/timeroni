"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Flame, TierFlames } from "@/components/TierFlames";
import { Segmented } from "@/components/tools/RoomParts";
import { foldFeed, type FeedItem } from "@/lib/play/feed";
import type { FeedEntry } from "@/lib/play/protocol";
import { listNames, pbText } from "@/lib/play/texts";
import { formatMs, type TimePrecision } from "@/lib/timer/time";

const nameOf = (who: { pid: string; name: string }, sMe: string): string => (who.pid === sMe ? "You" : who.name);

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

type React = (sId: string, bFlame: boolean) => void;

const N_MAX_TIER = 10;
/** The flames a PB got: each one more looks better, like the tiers of the streak. A tap gives the own one or takes it back; the own PB only shows them. */
function Flames({ item, sMe, onReact }: { item: FeedItem & { id: string }; sMe: string; onReact: React }) {
  const [bTapped, setTapped] = useState(false);
  const n = item.aFlames.length;
  const bMine = item.aFlames.some((f) => f.pid === sMe);
  const bOwnPb = item.pid === sMe;
  const nTier = Math.min(n, N_MAX_TIER);
  const sCount = `${n} ${n === 1 ? "flame" : "flames"}`;
  const pill = (
    <span key={n} style={{ boxShadow: "none" }} className={`flames inline-flex h-8 items-center gap-1 rounded-full px-2.5 font-mono text-[15px] font-bold [&_svg]:h-[18px] [&_svg]:w-[15px] ${n > 0 ? `streak-t${nTier}` : "flames-none bg-surface-2"} ${bMine ? "outline-2 -outline-offset-2 outline-fg" : ""} ${bTapped ? "flames-pop" : ""}`}>
      {n > 0 ? (
        <>
          {n}
          <TierFlames nTier={nTier} sIdPrefix={`pb-${item.id}`} />
        </>
      ) : (
        <Flame sId={`pb-${item.id}-0`} />
      )}
    </span>
  );
  if (bOwnPb) return n > 0 ? <span role="img" aria-label={sCount}>{pill}</span> : null;
  return (
    <button
      type="button"
      className="grid min-h-11 min-w-11 place-items-center"
      aria-pressed={bMine}
      aria-label={`Flame for ${item.name}, ${sCount}`}
      onClick={() => {
        setTapped(true);
        onReact(item.id, !bMine);
      }}
    >
      {pill}
    </button>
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
  onReact: React;
}

/** PBs with their flames, won races, who came and went. */
export function Feed({ aLog, sMe, nDp, ago, ownNote, onReact }: FeedProps) {
  const [show, setShow] = useState<"all" | "pb">("all");
  const elList = useRef<HTMLUListElement>(null);
  const aItems = foldFeed(aLog);
  const aPbs = aItems.filter((i) => i.k === "pb");
  const aShown = show === "pb" ? aPbs : aItems;
  const nLast = aShown.at(-1)?.n;
  useLayoutEffect(() => {
    const el = elList.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [nLast, show]);
  // Opened in a sheet it has no height yet at first.
  useEffect(() => {
    const el = elList.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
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
                <span className="flex items-center gap-2.5">
                  <span className="min-w-0 flex-1">
                    <b className="font-semibold">{nameOf(item, sMe)}</b> <span className="text-muted">PB {pbText(item.event, item.pbs)}</span>
                    {ago && <small className="block text-sm text-muted">{ago(item)}</small>}
                  </span>
                  <span className="font-mono text-[22px] font-bold text-pb-text">{pbValue(item, nDp)}</span>
                  <span className="flex min-w-16 shrink-0 justify-end">
                    <Flames item={item} sMe={sMe} onReact={onReact} />
                  </span>
                </span>
                {item.aFlames.length > 0 && <small className="block text-sm text-muted">{`${item.aFlames.length === 1 ? "Flame" : "Flames"} from ${listNames(item.aFlames.map((f) => (f.pid === sMe ? "you" : f.name)))}`}</small>}
                {item.pid === sMe && ownNote?.(item)}
              </>
            ) : (
              <Line item={item} sMe={sMe} nDp={nDp} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
