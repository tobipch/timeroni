"use client";
import type { ReactNode } from "react";
import { ChevronLeftIcon, DotsHIcon } from "@/components/Icons";

/* The frame of a rooms tool (Cube Battle, Manchester Prestige; approved prototypes "One screen", 2026-12-22):
 * one screen without tabs, everything that is not needed for the next solve sits in bottom sheets. */

export const S_ROOM_CARD = "rounded-3xl bg-surface p-4 shadow-sm";
/** A block inside a sheet. */
export const S_SHEET_CARD = "rounded-[20px] bg-surface-2 px-4 py-3";
export const S_PRIMARY = "h-[52px] w-full shrink-0 rounded-2xl bg-accent text-[17px] font-extrabold text-white disabled:opacity-60";
export const S_DANGER = "h-[52px] w-full shrink-0 rounded-2xl bg-holding/15 text-base font-extrabold text-fg";

/** Full-screen page of a joined room: as high as the screen, scrolls only when it does not fit. */
export function RoomPage({ children, sTestId, sLang }: { children: ReactNode; sTestId: string; sLang?: string }) {
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-bg" data-testid={sTestId} lang={sLang}>
      {children}
    </div>
  );
}

export const S_ROOM_COLUMN = "mx-auto flex min-h-full max-w-xl flex-col gap-2.5 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-[max(16px,env(safe-area-inset-bottom))]";

interface BarProps {
  sCode: string;
  sRoom: string;
  sCodeLabel: string;
  sCloseLabel: string;
  sMenuLabel: string;
  sTestId: string;
  onCode: () => void;
  onClose: () => void;
  onMenu: () => void;
  /** The room's own button (Invite, History). */
  children: ReactNode;
}

const S_BAR_ICON = "grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-surface shadow-sm";

/** Top bar: back to the tools (the place in the room stays), the code (tap copies it), one button, the menu. */
export function RoomBar({ sCode, sRoom, sCodeLabel, sCloseLabel, sMenuLabel, sTestId, onCode, onClose, onMenu, children }: BarProps) {
  return (
    <header className="flex shrink-0 items-center gap-2">
      <button type="button" className={S_BAR_ICON} aria-label={sCloseLabel} onClick={onClose}>
        <ChevronLeftIcon />
      </button>
      <button type="button" className="flex h-11 items-center gap-2 rounded-[14px] bg-surface px-3 shadow-sm" onClick={onCode}>
        <span className="text-xs font-semibold text-muted uppercase max-[374px]:hidden">{sRoom}</span>
        <span className="font-mono text-xl font-black tracking-[0.12em]" data-testid={sTestId}>
          {sCode}
        </span>
        <span className="sr-only">{sCodeLabel}</span>
      </button>
      <span className="flex-1" />
      {children}
      <button type="button" className={S_BAR_ICON} aria-label={sMenuLabel} onClick={onMenu}>
        <DotsHIcon />
      </button>
    </header>
  );
}

/** Switch track (the real checkbox covers its label invisibly, as in Settings). */
function Track() {
  return (
    <span aria-hidden="true" className="flex h-7 w-[46px] shrink-0 items-center rounded-full bg-muted/50 p-[3px] transition-colors group-has-checked:bg-ready">
      <span className="h-[22px] w-[22px] rounded-full bg-white shadow transition-transform group-has-checked:translate-x-[18px]" />
    </span>
  );
}

/** A switch as a pill (under the timer) or as a full row (in a menu). */
export function RoomSwitch({ sLabel, bOn, onChange, bRow = false }: { sLabel: string; bOn: boolean; onChange: (b: boolean) => void; bRow?: boolean }) {
  return (
    <label
      className={`group relative flex items-center gap-2.5 font-bold has-focus-visible:outline-2 has-focus-visible:outline-accent ${bRow ? "min-h-[54px] justify-between rounded-2xl bg-surface-2 px-4 text-base" : "h-11 rounded-full bg-surface-2 pr-1.5 pl-3.5 text-[15px] has-checked:bg-ready/15 max-[374px]:gap-1.5 max-[374px]:pl-3 max-[374px]:text-sm"}`}
    >
      <input type="checkbox" role="switch" className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0" checked={bOn} onChange={(e) => onChange(e.target.checked)} />
      <span>{sLabel}</span>
      <Track />
    </label>
  );
}

/** Two or more choices side by side (mode, language). */
export function Segmented<T extends string>({ sLabel, aOptions, value, onPick, bDisabled = false, sTestId, sClassName = "bg-surface shadow-sm" }: { sLabel: string; aOptions: readonly (readonly [T, string])[]; value: T; onPick: (v: T) => void; bDisabled?: boolean; sTestId?: string; sClassName?: string }) {
  return (
    <div className={`grid flex-1 auto-cols-fr grid-flow-col gap-1 rounded-[14px] p-1 ${sClassName}`} role="group" aria-label={sLabel} data-testid={sTestId}>
      {aOptions.map(([v, sName]) => (
        <button key={v} type="button" disabled={bDisabled} aria-pressed={v === value} className={`h-9 rounded-[10px] text-[15px] ${v === value ? "bg-fg font-bold text-bg" : "font-semibold text-muted"}`} onClick={() => onPick(v)}>
          {sName}
        </button>
      ))}
    </div>
  );
}

/** A short line at the top of the screen (somebody switched the event). */
export function RoomNotice({ sText, sTestId }: { sText: string; sTestId: string }) {
  return (
    <div className="rise-in fixed top-[calc(env(safe-area-inset-top)+12px)] left-1/2 z-50 max-w-[92vw] -translate-x-1/2 truncate rounded-full bg-fg px-4 py-2 text-sm font-bold text-bg shadow-lg" role="status" data-testid={sTestId}>
      {sText}
    </div>
  );
}

/** The other players with a remove button (menu sheets). */
export function PlayerList({ aPlayers, sRemove, removeLabel, onRemove }: { aPlayers: readonly { pid: string; name: string }[]; sRemove: string; removeLabel: (sName: string) => string; onRemove: (sPid: string) => void }) {
  return (
    <ul className={`${S_SHEET_CARD} py-0`}>
      {aPlayers.map((p) => (
        <li key={p.pid} className="flex min-h-14 items-center gap-3 border-t border-muted/20 first:border-t-0">
          <b className="min-w-0 flex-1 truncate">{p.name}</b>
          <button type="button" className="h-10 rounded-full bg-surface px-4 text-sm font-bold" aria-label={removeLabel(p.name)} onClick={() => onRemove(p.pid)}>
            {sRemove}
          </button>
        </li>
      ))}
    </ul>
  );
}
