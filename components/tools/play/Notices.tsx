"use client";
import { useEffect } from "react";
import { CloseIcon } from "@/components/Icons";
import type { FeedItem } from "@/lib/play/feed";
import type { Base } from "@/lib/play/game";
import { A_REACTIONS, type PgGame } from "@/lib/play/protocol";
import { eventName, fairText, goalText, pbText } from "@/lib/play/texts";
import { formatMs, type TimePrecision } from "@/lib/timer/time";
import { BaseField, useOwnBase } from "./GameOptions";
import { reactionsText } from "./Feed";

const N_NOTICE_MS = 8000;
const N_STRIP_MS = 5000;
type PbItem = Extract<FeedItem, { k: "pb" }>;

interface PbProps {
  item: PbItem;
  sMe: string;
  nDp: TimePrecision;
  /** A game is on the screen: one line at the top instead of the big panel. */
  bStrip: boolean;
  onClose: (n: number) => void;
  onReact: (sId: string, word: (typeof A_REACTIONS)[number] | null) => void;
}

/** Somebody set a PB: everyone in the room sees it (never during an own attempt, the room waits for its end). */
export function PbNotice({ item, sMe, nDp, bStrip, onClose, onReact }: PbProps) {
  const { n } = item;
  useEffect(() => {
    const nTimeout = window.setTimeout(() => onClose(n), bStrip ? N_STRIP_MS : N_NOTICE_MS);
    return () => window.clearTimeout(nTimeout);
  }, [n, bStrip, onClose]);
  const first = item.pbs[0];
  if (!first) return null;
  const bOwn = item.pid === sMe;
  const sTitle = `${bOwn ? "You" : item.name} set a PB: ${pbText(item.event, item.pbs)}`;
  const close = (
    <button type="button" className="absolute top-0 right-0 grid h-12 w-12 place-items-center" aria-label="Close" onClick={() => onClose(n)}>
      <CloseIcon />
    </button>
  );
  if (bStrip) {
    return (
      <section className="rise-in fixed inset-x-0 top-[max(6px,env(safe-area-inset-top))] z-50 mx-auto flex h-[52px] w-[min(544px,calc(100%-16px))] items-center gap-2.5 rounded-[14px] bg-[#ffd45c] pr-12 pl-3.5 text-[#1a1400]" role="status" data-testid="play-pb">
        <p className="min-w-0 flex-1 truncate font-semibold">{sTitle}</p>
        <span className="font-mono text-[22px] font-bold">{formatMs(first.ms, nDp)}</span>
        {close}
      </section>
    );
  }
  const mine = item.aReactions.find((r) => r.pid === sMe)?.word;
  const sReactions = reactionsText(item, sMe);
  const aMore = item.pbs.slice(1).map((p) => `${p.kind} ${formatMs(p.ms, nDp)}`);
  return (
    <section className="rise-in absolute inset-0 flex flex-col overflow-hidden rounded-[14px] bg-[#ffd45c] px-4 pt-3 pb-3 text-[#1a1400]" role="status" data-testid="play-pb">
      <p className="truncate pr-9 text-lg leading-snug font-semibold">{sTitle}</p>
      {close}
      <div className="mt-auto mb-0.5 font-mono text-[min(74px,18.5vw)] leading-none font-bold tracking-tight [@media(max-height:700px)]:text-[56px]">{formatMs(first.ms, nDp)}</div>
      <p className="mb-auto text-[15px]">
        {formatMs(first.before - first.ms, nDp)} faster than before{aMore.length > 0 ? `, ${aMore.join(", ")}` : ""}
      </p>
      <div className="flex min-h-11 items-center gap-1.5">
        {!bOwn &&
          A_REACTIONS.map((word) => (
            <button key={word} type="button" aria-pressed={mine === word} className={`min-h-11 rounded-[10px] px-3.5 text-[15px] font-semibold ${mine === word ? "bg-[#1a1400] text-[#ffd45c]" : "bg-[#1a1400]/10"}`} onClick={() => onReact(item.id, mine === word ? null : word)}>
              {word}
            </button>
          ))}
        <span className="min-w-0 flex-1 text-sm leading-tight">{sReactions || (bOwn ? "Everyone here sees this now." : "")}</span>
      </div>
    </section>
  );
}

/** Somebody asks for a race. */
export function Offer({ game, onAnswer }: { game: PgGame; onAnswer: (bYes: boolean, base: Base | null) => void }) {
  const own = useOwnBase(game.event, game.fair);
  const by = game.players.find((p) => p.pid === game.by);
  const bDuel = game.aAsked.length === 1;
  return (
    <section className="rise-in absolute inset-x-0 top-0 z-10 flex min-h-full flex-col gap-2 rounded-[14px] bg-accent p-4 text-white" role="alert" data-testid="play-offer">
      <h2 className="mt-auto text-2xl leading-tight font-bold">{bDuel ? `${by?.name ?? "Somebody"} challenges you` : `${by?.name ?? "Somebody"} starts a race`}</h2>
      <p className="mb-auto">{`${eventName(game.event)}, ${goalText(game).toLowerCase()}. ${fairText(game.fair)}`}</p>
      {game.fair !== "real" && own.base !== undefined && (own.base === null || own.base.src === "typed") && (
        <div className="text-white [&_input]:text-fg [&_span]:text-white">
          <BaseField event={game.event} base={own.base} onBase={own.onBase} />
        </div>
      )}
      <div className="flex gap-1.5">
        <button type="button" disabled={!own.bReady} className="min-h-12 flex-1 rounded-[10px] bg-white font-semibold text-[#223a86] disabled:opacity-60" onClick={() => onAnswer(true, game.fair === "real" ? null : (own.base ?? null))}>
          {bDuel ? "Accept" : "Join"}
        </button>
        <button type="button" className="min-h-12 flex-1 rounded-[10px] bg-black/20 font-semibold" onClick={() => onAnswer(false, null)}>
          Not now
        </button>
      </div>
    </section>
  );
}
