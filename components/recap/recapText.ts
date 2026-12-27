import type { Recap, RecapEvent } from "@/lib/recap/recap";
import type { Solve } from "@/lib/db/schema";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { effectiveMs } from "@/lib/stats/average";
import { formatMs } from "@/lib/timer/time";

/** Texts shared by the story and the ticket picture. */

export const eventName = (event: EventId) => getEvent(event).name;
export const countText = (n: number, sWord: string) => `${n.toLocaleString("en-US")} ${sWord}${n === 1 ? "" : "s"}`;
/** "3 Dec" with a space that does not break. */
export function dayText(sKey: string): string {
  const date = new Date(`${sKey}T12:00:00`);
  return `${date.getDate()}\u00a0${date.toLocaleDateString("en-US", { month: "short" })}`;
}
export function hoursText(nMs: number, bLong = false): string {
  const n = nMs >= 3_600_000 ? (nMs / 3_600_000).toFixed(1) : String(Math.round(nMs / 60_000));
  if (nMs >= 3_600_000) return `${n} ${bLong ? "hours" : "h"}`;
  return `${n} ${bLong ? (n === "1" ? "minute" : "minutes") : "min"}`;
}

/** A best single: "9.87", FMC "30", MultiBLD "5/6". */
export function bestText(solve: Solve): string {
  if (solve.multi) return `${solve.multi.solved}/${solve.multi.attempted}`;
  return formatMs(effectiveMs(solve), solve.event === "333fm" ? "moves" : 2);
}
/** For narrow places: no hundredths from a minute on. */
export const shortBest = (solve: Solve) => (!solve.multi && solve.event !== "333fm" && effectiveMs(solve) >= 60_000 ? formatMs(effectiveMs(solve), 2).split(".")[0] : bestText(solve)) ?? "";

export const withBest = (recap: Recap) => recap.aEvents.filter((e): e is RecapEvent & { best: Solve } => e.best !== null);

const N_ALL_ROUNDER = 10;
export function cuberType(recap: Recap): string {
  const [top] = recap.aEvents;
  if (recap.aEvents.length >= N_ALL_ROUNDER) return "All-rounder";
  return top && recap.aEvents.length > 2 && top.nMs > recap.nMs / 2 ? `${eventName(top.event)} main` : "Explorer";
}
