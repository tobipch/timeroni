import { getEvent, type EventId } from "@/lib/scramble/events";
import type { Base, Fair, Game } from "./game";
import type { RoomProblem } from "@/lib/rooms/client";
import type { PbClaim, PbKind } from "./history";

/* Texts of the Playground and the Battle royale. */

export const eventName = (sEvent: string): string => getEvent(sEvent as EventId).name;
export const M_GAME_NAME: Record<Game["type"], string> = { race: "Race", royale: "Battle royale" };
export const M_FAIR_NAME: Record<Fair, string> = { month: "Mean of last month", official: "Official average", real: "Real times" };
/** "You were 2.10% faster than your mean." */
export const M_FAIR_SHORT: Record<Fair, string> = { month: "mean", official: "official average", real: "" };
export const M_BASE_SOURCE: Record<Base["src"], string> = {
  month: "last 30 days",
  recent: "your last solves",
  official: "official",
  ao5: "best ao5 of the last 30 days",
  typed: "typed in",
};

export function goalText(game: Pick<Game, "type" | "n">): string {
  if (game.type === "royale") return game.n === 1 ? "The slowest is out" : "The slowest loses a heart";
  return game.n === 0 ? "No limit" : game.n === 1 ? "One solve" : `First to ${game.n}`;
}

export const fairText = (fair: Fair): string => (fair === "real" ? "Real times count." : `Everyone against their own ${fair === "month" ? "mean of the last month" : "official average"}.`);

export const formatDeviation = (n: number): string => `${n < 0 ? "\u2212" : "+"}${Math.abs(n * 100).toFixed(2)}%`;

const M_PB: Record<PbKind, string> = { single: "single", ao5: "ao5", ao12: "ao12" };
/** "3x3 single and ao5" */
export function pbText(sEvent: string, aPbs: readonly PbClaim[]): string {
  const aKinds = aPbs.map((p) => M_PB[p.kind]);
  return `${eventName(sEvent)} ${aKinds.length < 2 ? (aKinds[0] ?? "") : `${aKinds.slice(0, -1).join(", ")} and ${aKinds.at(-1)}`}`;
}

export const listNames = (aNames: readonly string[]): string => (aNames.length < 2 ? (aNames[0] ?? "") : `${aNames.slice(0, -1).join(", ")} and ${aNames.at(-1)}`);

/** "closes in 9 hours" */
export function closesText(nClosesAt: number, nNow: number): string {
  const nMinutes = Math.max(1, Math.round((nClosesAt - nNow) / 60_000));
  if (nMinutes < 60) return `closes in ${nMinutes} min`;
  const nHours = Math.round(nMinutes / 60);
  return `closes in ${nHours} ${nHours === 1 ? "hour" : "hours"}`;
}

export function playProblem(problem: RoomProblem, sName: string): string {
  if (problem === "unavailable") return `${sName} is not available yet (the server has no database).`;
  if (problem === "room") return "This room does not exist (any more).";
  if (problem === "offline") return "No connection. Check your internet and try again.";
  if (problem === "rate") return "Too many requests. Wait a moment.";
  return "Something went wrong. Try again.";
}
