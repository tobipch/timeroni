import { z } from "zod";
import { DNF, effectiveMs, averageOfValues } from "@/lib/stats/average";
import { sessionMean } from "@/lib/stats/summary";

/**
 * Versus mode (user request, Tools): two players on one device, same scramble, a round is decided when
 * both have finished. Stored on this device only (localStorage, Zod-validated): not in the normal
 * sessions, not synced, not exported.
 */
const resultSchema = z.object({ timeMs: z.number().int().min(0).max(36_000_000), penalty: z.enum(["none", "plus2", "dnf"]) });
export type VersusResult = z.infer<typeof resultSchema>;

export const versusRoundSchema = z.object({
  id: z.string().min(1).max(64),
  scramble: z.string().max(2000),
  /** Index 0 = player one (top half on a phone), 1 = player two. */
  results: z.tuple([resultSchema.nullable(), resultSchema.nullable()]),
  createdAt: z.number().int().min(0),
});
export type VersusRound = z.infer<typeof versusRoundSchema>;

export const versusSessionSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(50),
  players: z.tuple([z.string().max(20), z.string().max(20)]),
  event: z.string().max(16),
  scrambleType: z.string().regex(/^[a-z0-9_]{1,32}$/).optional(),
  /** First to this many points wins the session; null = open end. */
  nTarget: z.number().int().min(1).max(999).nullable(),
  /** Oldest first. */
  rounds: z.array(versusRoundSchema).max(20_000),
  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0),
});
export type VersusSession = z.infer<typeof versusSessionSchema>;

export type RoundOutcome = 0 | 1 | "tie" | null;

/** Who won a round: lower effective time; equal times or two DNFs are a tie; null while one is missing. */
export function roundOutcome(round: VersusRound): RoundOutcome {
  const [a, b] = round.results;
  if (!a || !b) return null;
  const nA = effectiveMs(a);
  const nB = effectiveMs(b);
  if (nA === nB) return "tie";
  return nA < nB ? 0 : 1;
}

/** Points: a win is 1, a tie gives both players 1 (user rule). */
export function score(rounds: readonly VersusRound[]): [number, number] {
  const a: [number, number] = [0, 0];
  for (const round of rounds) {
    const outcome = roundOutcome(round);
    if (outcome === "tie") {
      a[0]++;
      a[1]++;
    } else if (outcome !== null) a[outcome]++;
  }
  return a;
}

/** The session winner once a player reached the target (both at once: tie). */
export function sessionWinner(session: VersusSession): RoundOutcome {
  if (session.nTarget === null) return null;
  const [nA, nB] = score(session.rounds);
  if (nA >= session.nTarget && nB >= session.nTarget) return "tie";
  if (nA >= session.nTarget) return 0;
  if (nB >= session.nTarget) return 1;
  return null;
}

export interface PlayerStats {
  nAo5: number | null;
  nAo12: number | null;
  nMean: number | null;
}

/** A player's standard stats over their results, newest last (as the timer card: AO5, AO12, MEAN). */
export function playerStats(rounds: readonly VersusRound[], nPlayer: 0 | 1): PlayerStats {
  const aValues = rounds.flatMap((r) => (r.results[nPlayer] ? [effectiveMs(r.results[nPlayer])] : []));
  const last = (n: number) => (aValues.length < n ? null : averageOfValues(aValues.slice(-n)));
  const nMean = sessionMean(aValues);
  return { nAo5: last(5), nAo12: last(12), nMean: nMean === DNF ? DNF : nMean };
}
