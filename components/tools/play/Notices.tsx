"use client";
import { useEffect } from "react";
import { CloseIcon } from "@/components/Icons";
import type { FeedItem } from "@/lib/play/feed";
import type { Base } from "@/lib/play/game";
import type { PgGame } from "@/lib/play/protocol";
import { eventName, fairText, goalText, pbText } from "@/lib/play/texts";
import { formatMs, type TimePrecision } from "@/lib/timer/time";
import { BaseField, useOwnBase } from "./GameOptions";

const N_STRIP_MS = 5000;

interface PbProps {
  item: Extract<FeedItem, { k: "pb" }>;
  sMe: string;
  nDp: TimePrecision;
  onClose: (n: number) => void;
}

/** Somebody set a PB while a race is on the screen: one line at the top (never during an own attempt). */
export function PbNotice({ item, sMe, nDp, onClose }: PbProps) {
  const { n } = item;
  useEffect(() => {
    const nTimeout = window.setTimeout(() => onClose(n), N_STRIP_MS);
    return () => window.clearTimeout(nTimeout);
  }, [n, onClose]);
  const first = item.pbs[0];
  if (!first) return null;
  return (
    <section className="rise-in fixed inset-x-0 top-[max(6px,env(safe-area-inset-top))] z-50 mx-auto flex h-[52px] w-[min(544px,calc(100%-16px))] items-center gap-2.5 rounded-[14px] bg-[#ffd45c] pr-12 pl-3.5 text-[#1a1400]" role="status" data-testid="play-pb">
      <p className="min-w-0 flex-1 truncate font-semibold">{`${item.pid === sMe ? "You" : item.name} set a PB: ${pbText(item.event, item.pbs)}`}</p>
      <span className="font-mono text-[22px] font-bold">{formatMs(first.ms, nDp)}</span>
      <button type="button" className="absolute top-0 right-0 grid h-12 w-12 place-items-center" aria-label="Close" onClick={() => onClose(n)}>
        <CloseIcon />
      </button>
    </section>
  );
}

/** Somebody asks for a race. */
export function Offer({ game, onAnswer }: { game: PgGame; onAnswer: (bYes: boolean, base: Base | null) => void }) {
  const own = useOwnBase(game.event, game.fair);
  const by = game.players.find((p) => p.pid === game.by);
  const bDuel = game.aAsked.length === 1;
  return (
    <section className="flex shrink-0 flex-col gap-2 rounded-[14px] bg-accent p-4 text-white" role="alert" data-testid="play-offer">
      <h2 className="text-xl leading-tight font-bold">{bDuel ? `${by?.name ?? "Somebody"} challenges you` : `${by?.name ?? "Somebody"} starts a race`}</h2>
      <p className="mb-1">{`${eventName(game.event)}, ${goalText(game).toLowerCase()}. ${fairText(game.fair)}`}</p>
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
