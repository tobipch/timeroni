"use client";
import { useEffect, type CSSProperties } from "react";
import { averageSize, formatRecord, M_TIER_COLOUR, recordName, type RecordHit, type RecordTier, type RegionRecords } from "@/lib/records/records";

const M_TAG: Record<RecordTier, string> = { nr: "NR", cr: "CR", wr: "WR" };
const M_TAG_TEXT: Record<RecordTier, string> = { nr: "#00240c", cr: "#2a1600", wr: "#ffffff" };
const M_TITLE: Record<RecordTier, string> = { nr: "National record pace", cr: "Continental record pace", wr: "World record pace" };
const S_CROWN = "M1.5 4.2 7 9 12 1.5 17 9l5.5-4.8L20.4 15H3.6Z";

/**
 * Record crown (user request, approved prototype "Record Crowns"): green NR, orange CR, red WR with a white
 * outline, white gems and the letters, so it never reads as the theme-coloured PB crown.
 */
export function RecordCrown({ tier, nWidth, nTagPx, sClassName = "", bPop = false, sTestId }: { tier: RecordTier; nWidth: number; nTagPx: number; sClassName?: string; bPop?: boolean; sTestId?: string }) {
  const style = { "--tier": M_TIER_COLOUR[tier], "--tier-text": M_TAG_TEXT[tier] } as CSSProperties;
  return (
    <span className={`record-crown ${bPop ? "record-crown-pop" : ""} ${sClassName}`} style={style} data-testid={sTestId} data-tier={tier} role="img" aria-label={`Sub-${M_TAG[tier]}`}>
      <svg width={nWidth} height={(nWidth * 2) / 3} viewBox="-1.5 -1.5 27 19" aria-hidden="true">
        <path d={S_CROWN} fill={M_TIER_COLOUR[tier]} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="12" cy="11.3" r="1.5" fill="#fff" />
        <circle cx="7.4" cy="12" r="1" fill="#fff" opacity="0.85" />
        <circle cx="16.6" cy="12" r="1" fill="#fff" opacity="0.85" />
      </svg>
      <span className="record-crown-tag font-sans" style={{ fontSize: nTagPx }} aria-hidden="true">
        {M_TAG[tier]}
      </span>
    </span>
  );
}

export interface RecordNews {
  sId: string;
  aHits: RecordHit[];
  /** The user's values as shown on the timer ("5.21", "6.02"). */
  shown: Partial<Record<RecordHit["kind"], string>>;
  records: RegionRecords;
  sEvent: string;
}

const tierRank = (tier: RecordTier) => (tier === "wr" ? 3 : tier === "cr" ? 2 : 1);

/** The pop-up after a record solve: the highest tier, one line per record (single, average). Tap closes. */
export function RecordToast({ news, onDismiss }: { news: RecordNews; onDismiss: () => void }) {
  useEffect(() => {
    const nTimeout = window.setTimeout(onDismiss, 5000);
    return () => window.clearTimeout(nTimeout);
  }, [news, onDismiss]);
  const top = news.aHits.reduce((best, hit) => (tierRank(hit.tier) > tierRank(best.tier) ? hit : best));
  const sAverage = averageSize(news.sEvent)?.bMean ? "Mo3" : "Ao5";
  return (
    <button
      type="button"
      role="status"
      data-testid="record-toast"
      data-tier={top.tier}
      className="hide-when-active rise-in fixed top-[calc(env(safe-area-inset-top)+10px)] left-1/2 z-40 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-3 rounded-2xl bg-surface px-3.5 py-3 text-left shadow-lg"
      style={{ boxShadow: `0 0 0 1.5px ${M_TIER_COLOUR[top.tier]}, 0 0 0 3px rgb(255 255 255 / 0.2), 0 14px 40px rgb(0 0 0 / 0.45)` }}
      onClick={onDismiss}
    >
      <RecordCrown tier={top.tier} nWidth={44} nTagPx={12} bPop />
      <span className="min-w-0">
        <b className="block text-[17px] leading-tight">{M_TITLE[top.tier]}</b>
        {news.aHits.map((hit) => (
          <span key={hit.kind} className="block text-[13px] text-muted" data-testid={`record-line-${hit.kind}`}>
            {hit.kind === "single" ? "Single" : sAverage} <b className="font-mono text-fg">{news.shown[hit.kind]}</b> &middot; {recordName(hit.tier, news.records)}{" "}
            {formatRecord(hit.nRecord, hit.kind, news.sEvent)}
          </span>
        ))}
      </span>
    </button>
  );
}
