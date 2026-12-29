import * as z from "zod/mini";
import { DNF, effectiveMs, averageOfValues } from "@/lib/stats/average";
import { sessionMean } from "@/lib/stats/summary";

/**
 * Versus mode (user request, Tools): two to four players on one device (3 and 4: user request 2026-12-29), same
 * scramble, a round is decided when all have finished. Stored on this device only (localStorage, Zod-validated): not in
 * the normal sessions, not synced, not exported.
 */
const resultSchema = z.object({ timeMs: z.number().check(z.int(), z.gte(0), z.lte(36_000_000)), penalty: z.enum(["none", "plus2", "dnf"]) });
export type VersusResult = z.infer<typeof resultSchema>;

const N_MIN_PLAYERS = 2;
const N_MAX_PLAYERS = 4;
const S_SEATS = { 2: ["top", "bottom"], 3: ["top", "bottom left", "bottom right"], 4: ["top left", "top right", "bottom left", "bottom right"] } as const;
export type PlayerCount = keyof typeof S_SEATS;
export const A_PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4];
/** Where a player sits on a phone held upright, as named in the form. */
export const seatName = (nPlayers: PlayerCount, nPlayer: number): string => S_SEATS[nPlayers][nPlayer] ?? "";

const versusRoundSchema = z.object({
  id: z.string().check(z.minLength(1), z.maxLength(64)),
  scramble: z.string().check(z.maxLength(2000)),
  /** One entry per player, in the order of `players`; null = not finished yet. */
  results: z.array(z.nullable(resultSchema)).check(z.minLength(N_MIN_PLAYERS), z.maxLength(N_MAX_PLAYERS)),
  createdAt: z.number().check(z.int(), z.gte(0)),
});
export type VersusRound = z.infer<typeof versusRoundSchema>;

export const versusSessionSchema = z
  .object({
    id: z.string().check(z.minLength(1), z.maxLength(64)),
    name: z.string().check(z.maxLength(50)),
    players: z.array(z.string().check(z.maxLength(20))).check(z.minLength(N_MIN_PLAYERS), z.maxLength(N_MAX_PLAYERS)),
    event: z.string().check(z.maxLength(16)),
    scrambleType: z.optional(z.string().check(z.regex(/^[a-z0-9_]{1,32}$/))),
    /** First to this many points wins the session; null = open end. */
    nTarget: z.nullable(z.number().check(z.int(), z.gte(1), z.lte(999))),
    /** Oldest first. */
    rounds: z.array(versusRoundSchema).check(z.maxLength(20_000)),
    createdAt: z.number().check(z.int(), z.gte(0)),
    updatedAt: z.number().check(z.int(), z.gte(0)),
  })
  .check(z.refine((s) => s.rounds.every((r) => r.results.length === s.players.length), "one result per player in every round"));
export type VersusSession = z.infer<typeof versusSessionSchema>;

/** Is a result still missing? */
export const isRoundOpen = (round: VersusRound): boolean => round.results.some((r) => r === null);

/**
 * Who won a round: the lowest effective time. Several players with the same best time share it, and so do all when
 * everybody has a DNF. Null while a result is missing.
 */
export function roundWinners(round: VersusRound): number[] | null {
  if (isRoundOpen(round)) return null;
  const aValues = round.results.map((r) => (r ? effectiveMs(r) : DNF));
  const nBest = Math.min(...aValues);
  return aValues.flatMap((n, i) => (n === nBest ? [i] : []));
}

/** Points per player: a win is 1, a tie gives everybody who shares it 1 (user rule). */
export function score({ players, rounds }: Pick<VersusSession, "players" | "rounds">): number[] {
  const a = players.map(() => 0);
  for (const round of rounds) for (const n of roundWinners(round) ?? []) a[n] = (a[n] ?? 0) + 1;
  return a;
}

/** Who won the session: everybody who reached the target (several at once: a draw). Null while it goes on. */
export function sessionWinners(session: Pick<VersusSession, "players" | "rounds" | "nTarget">): number[] | null {
  const { nTarget } = session;
  if (nTarget === null) return null;
  const aWinners = score(session).flatMap((n, i) => (n >= nTarget ? [i] : []));
  return aWinners.length > 0 ? aWinners : null;
}

/** The name given to a session without one, within the 50 characters a name may have. */
export function defaultName(aPlayers: readonly string[]): string {
  const sName = aPlayers.join(" vs ");
  return sName.length <= 50 ? sName : `${sName.slice(0, 47)}...`;
}

export interface PlayerStats {
  nAo5: number | null;
  nAo12: number | null;
  nMean: number | null;
}

/** A player's standard stats over their results, newest last (as the timer card: AO5, AO12, MEAN). */
export function playerStats(rounds: readonly VersusRound[], nPlayer: number): PlayerStats {
  const aValues = rounds.flatMap((r) => (r.results[nPlayer] ? [effectiveMs(r.results[nPlayer])] : []));
  const last = (n: number) => (aValues.length < n ? null : averageOfValues(aValues.slice(-n)));
  const nMean = sessionMean(aValues);
  return { nAo5: last(5), nAo12: last(12), nMean: nMean === DNF ? DNF : nMean };
}
