import * as z from "zod/mini";
import { resultMs, N_MAX_PLAYERS, ordered, pastRounds, standing, type Game, type PastRound } from "./game";
import { eventSchema, pastRoundSchema, playerSchema } from "./protocol";

/*
 * Results of a race (user request 2027-01-01): every round of everybody, right after it and later under "Races" in the
 * friends' menu. Past races are kept on the device only, the newest first.
 */

const raceSchema = z.object({
  code: z.string(),
  nId: z.number(),
  /** When its first round was done. */
  at: z.number(),
  /** The id of this device's person in it. */
  sMe: z.string(),
  event: eventSchema,
  n: z.number(),
  fair: z.enum(["month", "official", "real"]),
  /** In the order of the list at that moment, with the points they have. */
  players: z.array(playerSchema).check(z.maxLength(N_MAX_PLAYERS)),
  aRounds: z.array(pastRoundSchema),
  winner: z.nullable(z.string()),
  /** false: left, or interrupted before it was decided. */
  bOver: z.boolean(),
});
export type PastRace = z.infer<typeof raceSchema>;

/** The race as it stands, null before its first round is done. */
export function raceResult(game: Game, sCode: string, sMe: string, nNow: number): PastRace | null {
  const aRounds = pastRounds(game);
  if (game.type !== "race" || aRounds.length === 0) return null;
  const now = standing(game);
  return { code: sCode, nId: game.nId, at: nNow, sMe, event: game.event, n: game.n, fair: game.fair, players: ordered(game, now), aRounds, winner: now.winner, bOver: now.bOver };
}

/** Best and mean of one player; DNFs are left out. null without a time. */
export function raceNumbers(aRounds: readonly PastRound[], sPid: string): { nBest: number; nMean: number } | null {
  const aMs = aRounds.flatMap((r) => r.res[sPid] ?? []).map(resultMs).filter(Number.isFinite);
  return aMs.length === 0 ? null : { nBest: Math.min(...aMs), nMean: aMs.reduce((a, b) => a + b, 0) / aMs.length };
}

const S_KEY = "timeroni.races.v1";
const N_RACES_MAX = 100;
/** The solves' write-ahead log lives in the same storage: a few long races must not fill it. */
const N_CHARS_MAX = 300_000;
/** A room's code can come back later for other people. */
const N_SAME_MS = 24 * 3_600_000;

export function loadRaces(): PastRace[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(S_KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.flatMap((r) => {
          const parsed = raceSchema.safeParse(r);
          return parsed.success ? [parsed.data] : [];
        })
      : [];
  } catch (cause: unknown) {
    console.warn("Past races not readable:", cause);
    return [];
  }
}

const isSame = (a: PastRace, b: PastRace): boolean => a.code === b.code && a.nId === b.nId && Math.abs(a.at - b.at) < N_SAME_MS;

/** Puts the race first, or brings the one that is already there up to date. */
export function withRace(aRaces: readonly PastRace[], race: PastRace): PastRace[] {
  const old = aRaces.find((r) => isSame(r, race));
  const aAll = [{ ...race, at: old?.at ?? race.at }, ...aRaces.filter((r) => r !== old)].slice(0, N_RACES_MAX);
  let nChars = 0;
  return aAll.filter((r, i) => (nChars += JSON.stringify(r).length) <= N_CHARS_MAX || i === 0);
}

export function saveRace(race: PastRace): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(withRace(loadRaces(), race)));
  } catch (cause: unknown) {
    // Storage full or blocked: the result is still on the screen.
    console.warn("Race not kept:", cause);
  }
}
