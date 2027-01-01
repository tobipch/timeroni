import type { EventId } from "@/lib/scramble/events";
import type { Penalty } from "@/lib/timer/time";

/*
 * Races between friends and the Battle royale (Tools, user request, approved prototype 2026-12-31): everyone solves
 * the same scramble. Race: the fastest gets the point. Royale: the slowest loses a heart, without hearts you are out.
 * To be fair, a time can be measured against the player's own number (mean of the last month, official average).
 * Pure rules, shared by the server (which owns the state) and the client.
 */

export type GameType = "race" | "royale";
export const A_FAIR = ["month", "official", "real"] as const;
/** What a time is measured against: own mean of the last month, own official average, or nothing (the plain time). */
export type Fair = (typeof A_FAIR)[number];
/** Points to win a race; 0 = no limit (until somebody stops it, user request). */
export const A_RACE_POINTS = [1, 3, 5, 0] as const;
export const A_HEARTS = [1, 2, 3] as const;
export const N_MIN_PLAYERS: Record<GameType, number> = { race: 2, royale: 3 };
export const N_MAX_PLAYERS = 16;

/** Where a player's number comes from (shown next to it, so nobody wonders). */
export const A_BASE_SOURCES = ["month", "recent", "official", "ao5", "typed"] as const;
export interface Base {
  ms: number;
  src: (typeof A_BASE_SOURCES)[number];
}

/** A result: time as measured and its penalty. */
export interface Result {
  id: string;
  ms: number;
  pen: Penalty;
}

export interface Player {
  pid: string;
  name: string;
  base: Base | null;
  /** Hearts left (royale). */
  nHearts: number;
  /** Points (race). */
  nPoints: number;
  /** 0 = still in, else the round in which the player went out or left. */
  nOut: number;
  /** Gone; after a finished round it still counts, so nOut is set with the next one. */
  bLeft: boolean;
}

export interface Round {
  scramble: string | null;
  res: Record<string, Result>;
  /** Everyone is done: the round counts. */
  bDone: boolean;
}

/** A round that counts, as the results show it. */
export interface PastRound {
  nRound: number;
  /** A player without an entry was not in it any more. */
  res: Record<string, Pick<Result, "ms" | "pen">>;
  /** Who got the point or lost a heart. */
  aHit: string[];
}
/** More are not kept (a race without a limit); the points stay right. */
const N_PAST_ROUNDS = 100;

export interface Game {
  nId: number;
  type: GameType;
  /** Who started it (can start early and stop a race without a limit). */
  by: string;
  event: EventId;
  /** Points to win (0 = no limit) or hearts. */
  n: number;
  fair: Fair;
  st: "join" | "solve" | "result" | "end";
  /** Who was asked to a race; the answer "not now" is in aNo. */
  aAsked: string[];
  aNo: string[];
  /** As it stood before the open round. */
  players: Player[];
  nRound: number;
  cur: Round;
  /** The rounds before the open one, oldest first. */
  aRounds: PastRound[];
  /** The scramble a device had ready for the next round. */
  sNext: string | null;
  /** join: starts by itself; solve: who is missing then gets a DNF; result: the next round. Server time, null = no limit. */
  nUntil: number | null;
  /** Only one player is missing: the shorter wait has begun. */
  bLast: boolean;
  /** A race without a limit was stopped; it can go on. */
  bStopped: boolean;
}

export const newRound = (scramble: string | null = null): Round => ({ scramble, res: {}, bDone: false });

export const newPlayer = (game: Pick<Game, "type" | "n">, pid: string, name: string, base: Base | null): Player => ({
  pid,
  name,
  base,
  nHearts: game.type === "royale" ? game.n : 0,
  nPoints: 0,
  nOut: 0,
  bLeft: false,
});

const DNF = Number.POSITIVE_INFINITY;
export const resultMs = (r: Pick<Result, "ms" | "pen">): number => (r.pen === "dnf" ? DNF : r.ms + (r.pen === "plus2" ? 2000 : 0));

/** What decides a round: the plain time, or the time as a share of the own number. A DNF or no result is the slowest. */
function score(game: Pick<Game, "fair">, player: Player, result: Result | undefined): number {
  if (!result) return DNF;
  return game.fair === "real" || !player.base ? resultMs(result) : resultMs(result) / player.base.ms;
}

export interface Standing {
  players: Player[];
  /** The open round, once it is done: who got the point or lost a heart. */
  aHit: string[];
  winner: string | null;
  bOver: boolean;
}

/** The standing including the open round once it is done. Worked out from the results, so a later +2 or DNF counts. */
export function standing(game: Game): Standing {
  const players = game.players.map((p) => ({ ...p }));
  const aIn = players.filter((p) => !p.nOut);
  let aHit: Player[] = [];
  if (game.cur.bDone && aIn.length > 0) {
    const aScores = aIn.map((p) => score(game, p, game.cur.res[p.pid]));
    if (game.type === "royale") {
      const nWorst = Math.max(...aScores);
      aHit = aIn.filter((_, i) => aScores[i] === nWorst);
      // All level (or all DNF): nobody loses a heart.
      if (aHit.length === aIn.length) aHit = [];
      for (const p of aHit) {
        p.nHearts--;
        if (p.nHearts === 0) p.nOut = game.nRound;
      }
    } else {
      const nBest = Math.min(...aScores);
      if (nBest !== DNF) aHit = aIn.filter((_, i) => aScores[i] === nBest);
      for (const p of aHit) p.nPoints++;
    }
  }
  return { players, aHit: aHit.map((p) => p.pid), ...outcome(game, players) };
}

/** Every round that counts, with the open one once it is done (its penalties can still change). */
export function pastRounds(game: Game): PastRound[] {
  if (!game.cur.bDone) return game.aRounds;
  const res = Object.fromEntries(Object.entries(game.cur.res).map(([sPid, { ms, pen }]) => [sPid, { ms, pen }]));
  return [...game.aRounds, { nRound: game.nRound, res, aHit: standing(game).aHit }].slice(-N_PAST_ROUNDS);
}

function outcome(game: Game, players: readonly Player[]): Pick<Standing, "winner" | "bOver"> {
  const aIn = players.filter((p) => !p.nOut && !p.bLeft);
  if (game.type === "race" && game.n === 0) {
    // No limit: over when it is stopped (or nobody is left to race); most points win, level points are a draw.
    const bOver = game.bStopped || aIn.length < 2;
    const nMost = Math.max(0, ...players.map((p) => p.nPoints));
    const aBest = players.filter((p) => p.nPoints === nMost);
    return { bOver, winner: bOver && aBest.length === 1 ? (aBest[0]?.pid ?? null) : null };
  }
  if (aIn.length === 0) return { bOver: true, winner: null };
  if (aIn.length === 1) return { bOver: true, winner: aIn[0]?.pid ?? null };
  if (game.type === "royale") return { bOver: false, winner: null };
  const nMost = Math.max(...aIn.map((p) => p.nPoints));
  const aBest = aIn.filter((p) => p.nPoints === nMost);
  // Level at the last point: one more round.
  return nMost >= game.n && aBest.length === 1 ? { bOver: true, winner: aBest[0]?.pid ?? null } : { bOver: false, winner: null };
}

/**
 * Open for whoever comes until the host starts it: a Battle royale, and the first race of a room (its friends were
 * asked elsewhere). "Play again" asks the people who are there instead, with a countdown.
 */
export const isLobby = (game: Pick<Game, "st" | "nUntil">): boolean => game.st === "join" && game.nUntil === null;

export const isIn = (game: Game, sPid: string): boolean => game.players.some((p) => p.pid === sPid && !p.nOut && !p.bLeft);
/** Still in once the open round counts. */
const isAlive = (game: Game, sPid: string): boolean => standing(game).players.some((p) => p.pid === sPid && !p.nOut && !p.bLeft);
/** Players who still owe a result for the open round. */
export const missing = (game: Game): Player[] => game.players.filter((p) => !p.nOut && !game.cur.res[p.pid]);

/** Whether this player may stop a race without a limit: with two either of them, else who started it. */
export function canStop(game: Game, sPid: string): boolean {
  if (game.type !== "race" || game.n !== 0 || game.bStopped || (game.st !== "solve" && game.st !== "result") || !isAlive(game, sPid)) return false;
  return game.by === sPid || game.players.filter((p) => !p.nOut && !p.bLeft).length === 2;
}

/** Distance to the own number, 0.05 = 5 % slower; null for a DNF or without a number. */
export function deviation(player: Player, result: Pick<Result, "ms" | "pen">): number | null {
  const nMs = resultMs(result);
  return nMs === DNF || !player.base ? null : nMs / player.base.ms - 1;
}

/** The order of the list: by the open round once it is done, by points while it runs, by place at the end. */
export function ordered(game: Game, now: Standing): Player[] {
  const mScore = new Map(now.players.map((p) => [p.pid, score(game, p, game.cur.res[p.pid])]));
  const byScore = (a: Player, b: Player) => {
    const nA = mScore.get(a.pid) ?? DNF;
    const nB = mScore.get(b.pid) ?? DNF;
    return nA === nB ? 0 : nA - nB;
  };
  const isGone = (p: Player) => p.bLeft || (p.nOut > 0 && p.nOut < game.nRound);
  const place = (p: Player) => (p.pid === now.winner ? Infinity : p.nOut || (p.bLeft ? game.nRound : Number.MAX_SAFE_INTEGER));
  return [...now.players].sort((a, b) => {
    if (game.st === "end" || (game.st === "result" && now.bOver)) {
      const nPlace = game.type === "race" ? Number(b.pid === now.winner) - Number(a.pid === now.winner) : place(b) - place(a);
      return nPlace || b.nPoints - a.nPoints || byScore(a, b);
    }
    if (isGone(a) !== isGone(b)) return Number(isGone(a)) - Number(isGone(b));
    if (game.st === "result") return byScore(a, b);
    return game.type === "race" ? b.nPoints - a.nPoints : 0;
  });
}
