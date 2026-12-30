import { N_CB_DNF } from "@/lib/battle/rules";

/**
 * Tournament in Cube Battle (user request, approved prototype 2026-12-23): knockout, every match goes to a
 * number of won solves, all matches of a round run at the same time. Pure rules, shared by server and client.
 */

export const A_CUP_WINS = [1, 2, 3, 5] as const;
export type CupWins = (typeof A_CUP_WINS)[number];
/** "average": the fastest players meet late and get the free places; "random": drawn. */
export const A_CUP_DRAWS = ["average", "random"] as const;
export type CupDraw = (typeof A_CUP_DRAWS)[number];
export const N_CUP_MIN_PLAYERS = 2;
export const N_CUP_MAX_PLAYERS = 16;

export interface CupPlayer {
  pid: string;
  name: string;
}

/** The last finished solve of a match. */
interface CupLast {
  nSolve: number;
  nAMs: number;
  nBMs: number;
  /** Nobody gets the point for equal times or two DNFs. */
  winner: string | null;
}

interface MatchBase {
  /** Player ids; null while the match before is not decided. */
  a: string | null;
  b: string | null;
  /** No opponent in the first round: a goes on. */
  bFree: boolean;
  nA: number;
  nB: number;
  /** The open solve, from 1. */
  nSolve: number;
  last: CupLast | null;
  winner: string | null;
  /** Decided because the other one left the room. */
  bLeft: boolean;
}

/** As the server stores it. */
interface CupMatch extends MatchBase {
  sScramble: string | null;
  mResults: Record<string, number>;
}

/** As a player sees it: the other one's time stays secret until the solve is over, the scramble only in the own match. */
export interface CupMatchView extends MatchBase {
  sScramble: string | null;
  /** Players who are done with the open solve. */
  aDone: string[];
  nMyMs: number | null;
}

interface CupBase<M> {
  nId: number;
  event: string;
  nTo: CupWins;
  aPlayers: CupPlayer[];
  /** First round to final. */
  aRounds: M[][];
}
export type Cup = CupBase<CupMatch>;
export type CupView = CupBase<CupMatchView>;

/** Which seed stands where in the first round, so that the best two only meet in the final. */
export function seedOrder(nSize: number): number[] {
  let aOrder = [0];
  while (aOrder.length < nSize) {
    const nNext = aOrder.length * 2;
    aOrder = aOrder.flatMap((n) => [n, nNext - 1 - n]);
  }
  return aOrder;
}

/** Players in the order of the draw. Without an average (null) a player comes after those with one. */
export function drawPlayers<P extends CupPlayer & { nAverageMs: number | null }>(aPlayers: readonly P[], draw: CupDraw, random: () => number): P[] {
  const aMixed = [...aPlayers];
  for (let i = aMixed.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [aMixed[i], aMixed[j]] = [aMixed[j] as P, aMixed[i] as P];
  }
  if (draw === "random") return aMixed;
  // The sort is stable: equal ones stay as drawn.
  return aMixed.sort((x, y) => (x.nAverageMs ?? Infinity) - (y.nAverageMs ?? Infinity) || 0);
}

const emptyMatch = (): CupMatch => ({ a: null, b: null, bFree: false, nA: 0, nB: 0, nSolve: 1, last: null, winner: null, bLeft: false, sScramble: null, mResults: {} });

/** A new tournament; aSeeded comes from drawPlayers. */
export function newCup(nId: number, event: string, nTo: CupWins, aSeeded: readonly CupPlayer[]): Cup {
  let nSize = 2;
  while (nSize < aSeeded.length) nSize *= 2;
  const aOrder = seedOrder(nSize);
  const aRounds: CupMatch[][] = [];
  for (let n = nSize / 2; n >= 1; n /= 2) aRounds.push(Array.from({ length: n }, emptyMatch));
  (aRounds[0] as CupMatch[]).forEach((match, i) => {
    match.a = aSeeded[aOrder[i * 2] as number]?.pid ?? null;
    match.b = aSeeded[aOrder[i * 2 + 1] as number]?.pid ?? null;
    match.bFree = match.b === null;
  });
  return settleCup({ nId, event, nTo, aPlayers: aSeeded.map(({ pid, name }) => ({ pid, name })), aRounds }, () => true);
}

/** Decides what can be decided (free places, enough points, a player who left) and fills the next round. */
export function settleCup(cup: Cup, isHere: (sPid: string) => boolean): Cup {
  const aRounds = cup.aRounds.map((aMatches) => aMatches.map((m) => ({ ...m })));
  aRounds.forEach((aMatches, r) => {
    aMatches.forEach((m, i) => {
      if (m.winner === null) {
        if (m.bFree) m.winner = m.a;
        else if (m.a !== null && m.b !== null) {
          if (m.nA >= cup.nTo) m.winner = m.a;
          else if (m.nB >= cup.nTo) m.winner = m.b;
          else if (!isHere(m.a) || !isHere(m.b)) {
            // Both gone: the first one goes on, and loses the next match the same way.
            m.winner = isHere(m.b) ? m.b : m.a;
            m.bLeft = true;
          }
        }
        if (m.winner !== null) {
          m.sScramble = null;
          m.mResults = {};
        }
      }
      const next = aRounds[r + 1]?.[i >> 1];
      if (next && m.winner !== null) next[i % 2 === 0 ? "a" : "b"] = m.winner;
    });
  });
  return { ...cup, aRounds };
}

/** Changes one match; the same cup when the place does not exist. */
function withMatch(cup: Cup, nRound: number, nIndex: number, change: (m: CupMatch) => CupMatch | null): Cup {
  const match = cup.aRounds[nRound]?.[nIndex];
  const next = match ? change(match) : null;
  if (!next) return cup;
  return { ...cup, aRounds: cup.aRounds.map((a, r) => (r === nRound ? a.map((m, i) => (i === nIndex ? next : m)) : a)) };
}

const isPlayer = (m: MatchBase, sPid: string): boolean => m.a === sPid || m.b === sPid;
/** Both players are known and nobody has won yet. */
export const isOpen = (m: MatchBase): boolean => m.a !== null && m.b !== null && m.winner === null;

export interface CupPlace {
  nRound: number;
  nIndex: number;
  nSolve: number;
}

/** The scramble of a match's open solve: the first one sent by one of its players counts. */
export function setCupScramble(cup: Cup, sPid: string, at: CupPlace, sScramble: string): Cup {
  return withMatch(cup, at.nRound, at.nIndex, (m) => (isOpen(m) && isPlayer(m, sPid) && m.nSolve === at.nSolve && m.sScramble === null ? { ...m, sScramble } : null));
}

const sortValue = (nMs: number): number => (nMs === N_CB_DNF ? Infinity : nMs);

/**
 * A player's result; the second one decides the solve and opens the next one, with sNext if that player had a
 * scramble ready. The caller settles the cup afterwards.
 */
export function addCupResult(cup: Cup, sPid: string, at: CupPlace, nMs: number, sNext: string | null = null): Cup {
  return withMatch(cup, at.nRound, at.nIndex, (m) => {
    if (!isOpen(m) || !isPlayer(m, sPid) || m.nSolve !== at.nSolve || m.sScramble === null || m.mResults[sPid] !== undefined) return null;
    const mResults = { ...m.mResults, [sPid]: nMs };
    const nAMs = mResults[m.a as string];
    const nBMs = mResults[m.b as string];
    if (nAMs === undefined || nBMs === undefined) return { ...m, mResults };
    const nDiff = Math.sign(sortValue(nAMs) - sortValue(nBMs)) || 0;
    return {
      ...m,
      nA: m.nA + (nDiff < 0 ? 1 : 0),
      nB: m.nB + (nDiff > 0 ? 1 : 0),
      last: { nSolve: m.nSolve, nAMs, nBMs, winner: nDiff < 0 ? m.a : nDiff > 0 ? m.b : null },
      nSolve: m.nSolve + 1,
      sScramble: sNext,
      mResults: {},
    };
  });
}

export function cupView(cup: Cup, sPid: string): CupView {
  return {
    ...cup,
    aRounds: cup.aRounds.map((aMatches) =>
      aMatches.map(({ mResults, sScramble, ...m }) => ({ ...m, sScramble: isPlayer(m, sPid) ? sScramble : null, aDone: Object.keys(mResults), nMyMs: mResults[sPid] ?? null })),
    ),
  };
}

/** The winner of the final, null while the tournament runs. */
export const championOf = (cup: CupBase<MatchBase>): string | null => cup.aRounds.at(-1)?.[0]?.winner ?? null;

/** The first round that still has an open match (the final once everything is decided). */
export function currentRound(cup: CupBase<MatchBase>): number {
  const n = cup.aRounds.findIndex((a) => a.some((m) => m.winner === null));
  return n < 0 ? cup.aRounds.length - 1 : n;
}

/** The player's match that is not decided yet and has both players; null when there is none (now). */
export function openMatchOf(cup: CupView, sPid: string): { match: CupMatchView; nRound: number; nIndex: number } | null {
  for (const [nRound, aMatches] of cup.aRounds.entries()) {
    const nIndex = aMatches.findIndex((m) => isOpen(m) && isPlayer(m, sPid));
    const match = aMatches[nIndex];
    if (match) return { match, nRound, nIndex };
  }
  return null;
}

/** Lost a match. */
export const isOut = (cup: CupBase<MatchBase>, sPid: string): boolean => cup.aRounds.flat().some((m) => isPlayer(m, sPid) && m.winner !== null && m.winner !== sPid);

/** The other player of a match. */
export const foeOf = (m: MatchBase, sPid: string): string | null => (m.a === sPid ? m.b : m.a);

/** First, second and the losers of the semi-finals. */
export function podium(cup: CupBase<MatchBase>): { first: string; second: string | null; aThird: string[] } | null {
  const final = cup.aRounds.at(-1)?.[0];
  if (!final?.winner) return null;
  const aSemi = cup.aRounds.length > 1 ? (cup.aRounds.at(-2) ?? []) : [];
  return { first: final.winner, second: foeOf(final, final.winner), aThird: aSemi.flatMap((m) => (m.bFree || !m.winner ? [] : [foeOf(m, m.winner) ?? ""])).filter(Boolean) };
}

/** "Final", "Semi-finals", "Quarter-finals", "Round of 16"; short ones for the columns of the bracket. */
export function roundName(nRounds: number, nRound: number, kind: "title" | "short" | "one"): string {
  const nFromEnd = nRounds - 1 - nRound;
  const aNames = { title: ["Final", "Semi-finals", "Quarter-finals"], short: ["Final", "Semi", "Quarter"], one: ["Final", "Semi-final", "Quarter-final"] }[kind];
  return aNames[nFromEnd] ?? (kind === "short" ? "First" : "Round of 16");
}
