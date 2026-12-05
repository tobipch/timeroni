import { z } from "zod";

/*
 * The clock of FMC (60 minutes, counting down) and MultiBLD (counting up to the attempt's limit). It runs on
 * the wall clock and is kept in localStorage, so it survives a locked screen, a closed app or a reload.
 */

const S_KEY = "timeroni.eventClock.v1";
export const N_FMC_LIMIT_MS = 60 * 60_000;
/** Longest stored clock: the MultiBLD limit of 100 minutes (lib/stats/multi.ts). */
const N_MAX_CLOCK_MS = 100 * 60_000;
/** "5 minutes left" (FMC judges call it; the same warning for MultiBLD). */
export const N_WARN_LEFT_MS = 5 * 60_000;

const clockSchema = z.object({
  sSessionId: z.string().min(1).max(64),
  kind: z.enum(["fmc", "multi"]),
  nStart: z.number().int().min(0),
  nLimitMs: z.number().int().min(1).max(N_MAX_CLOCK_MS),
  /** MultiBLD: the cube count the attempt was started with. */
  nCubes: z.number().int().min(1).max(200).optional(),
});
export type EventClockState = z.infer<typeof clockSchema>;

export interface ClockView {
  nElapsedMs: number;
  nLeftMs: number;
  bWarn: boolean;
  bOver: boolean;
}

export function clockView(clock: EventClockState, nNow: number): ClockView {
  const nElapsedMs = Math.min(clock.nLimitMs, Math.max(0, nNow - clock.nStart));
  const nLeftMs = clock.nLimitMs - nElapsedMs;
  return { nElapsedMs, nLeftMs, bWarn: nLeftMs <= N_WARN_LEFT_MS, bOver: nLeftMs <= 0 };
}

/** "59:59": minutes and seconds; counting down rounds up (shows 60:00 at the start, 0:00 only at the end). */
export function clockText(nMs: number, bDown: boolean): string {
  const nSeconds = bDown ? Math.ceil(nMs / 1000) : Math.floor(nMs / 1000);
  return `${Math.floor(nSeconds / 60)}:${String(nSeconds % 60).padStart(2, "0")}`;
}

export function loadClock(sSessionId: string): EventClockState | null {
  try {
    const parsed = clockSchema.safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "null"));
    return parsed.success && parsed.data.sSessionId === sSessionId ? parsed.data : null;
  } catch (error) {
    // Unreadable storage: no running clock (the attempt can still be entered by hand).
    console.warn("Event clock not readable", error);
    return null;
  }
}

export function saveClock(clock: EventClockState | null): void {
  try {
    if (clock) localStorage.setItem(S_KEY, JSON.stringify(clock));
    else localStorage.removeItem(S_KEY);
  } catch (error) {
    // Storage blocked: the clock still runs while the page stays open.
    console.warn("Event clock not saved", error);
  }
}
