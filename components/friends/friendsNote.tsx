import type { ReactNode } from "react";
import type { Ask } from "@/lib/friends/protocol";
import { askText } from "@/lib/friends/view";
import { pbText } from "@/lib/play/texts";
import { formatMs, type TimePrecision } from "@/lib/timer/time";
import type { Notice } from "./useNotice";

interface Options {
  /** Somebody asks: it stays until it is answered in the menu. */
  ask: Ask | undefined;
  notice: Notice | null;
  /** The answer to something the person did comes first, other news wait behind a question. */
  sAnswer: string | null;
  sNews: string | null;
  name: (sId: string) => string;
  nDp: TimePrecision;
}

/** What slides out on the friends' line, and a key for its animation. */
export function friendsNote({ ask, notice, sAnswer, sNews, name, nDp }: Options): { sKey: string; content: ReactNode } {
  if (sAnswer) return { sKey: sAnswer, content: sAnswer };
  if (ask) {
    return {
      sKey: `ask${ask.id}${ask.at}`,
      content: (
        <>
          <b>{name(ask.id)}</b> {askText(ask)}
        </>
      ),
    };
  }
  if (sNews) return { sKey: sNews, content: sNews };
  if (!notice) return { sKey: "", content: null };
  const sKey = `n${notice.n}`;
  if (notice.k !== "pb") {
    return {
      sKey,
      content: (
        <>
          <b>{notice.name}</b> {notice.text}
        </>
      ),
    };
  }
  return {
    sKey,
    // The time is never cut off, only a long name. (All kinds of the PB are in the menu.)
    content: (
      <span className="flex gap-1.5">
        <b className="truncate">{notice.name}</b>
        <span className="shrink-0">{pbText(notice.event, notice.pbs.slice(0, 1)).replace(/ single$/, "")} PB</span>
        <b className="shrink-0 font-mono">{formatMs(notice.pbs[0]?.ms ?? 0, nDp)}</b>
      </span>
    ),
  };
}
