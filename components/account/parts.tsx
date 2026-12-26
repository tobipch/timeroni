import type { ReactNode } from "react";
import { A_EVENTS, type EventId } from "@/lib/scramble/events";
import { A_MONTHS } from "@/lib/stats/timeGroups";

export const S_BIG = "block font-mono font-bold tabular-nums leading-tight";

export const formatCount = (n: number) => n.toLocaleString("en-US");
export const countText = (n: number, sWord: string) => `${formatCount(n)} ${sWord}${n === 1 ? "" : "s"}`;
export const dateText = (date: Date) => `${date.getDate()} ${A_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
export const monthText = (nMs: number) => {
  const date = new Date(nMs);
  return `${A_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};
/** Local date of a day key ("2026-12-26"). */
export function keyDate(sKey: string): Date {
  const [nYear, nMonth, nDay] = sKey.split("-").map(Number) as [number, number, number];
  return new Date(nYear, nMonth - 1, nDay);
}
export const eventName = (event: EventId) => A_EVENTS.find((e) => e.id === event)?.name ?? event;

export function Card({ sTitle, aside, bWide = false, sTestId, children }: { sTitle: string; aside?: ReactNode; bWide?: boolean; sTestId: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl bg-surface p-4 ${bWide ? "md:col-span-2" : ""}`} aria-label={sTitle} data-testid={sTestId}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-xl leading-tight font-bold">{sTitle}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Pills to choose one of a few values (years, clock mode). */
export function Pills<T extends string | number>({ sLabel, aOptions, value, onChange }: { sLabel: string; aOptions: readonly { value: T; sText: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={sLabel}>
      {aOptions.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          className={`min-h-9 rounded-full px-3.5 text-sm font-medium ${o.value === value ? "bg-accent text-white" : "bg-surface-2 text-muted"}`}
          onClick={() => onChange(o.value)}
        >
          {o.sText}
        </button>
      ))}
    </div>
  );
}
