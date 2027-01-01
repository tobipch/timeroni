import { isIn, isLobby, missing, N_MIN_PLAYERS, newRound, pastRounds, standing, type Game, type Player } from "@/lib/play/game";
import { getEvent } from "@/lib/scramble/events";

/*
 * The referee of races and the Battle royale: moves a game on when everyone is done or the time is up. It runs on every
 * request to the room (devices poll every 1-5 s), so nothing has to run on the server in between.
 */

/** People finish the solve they are in and see the question only then. */
export const N_JOIN_MS = 60_000;
/** Everyone asked has answered: a moment to put the phone down. */
const N_ANSWERED_MS = 1500;
/** The result of a round stays this long; a penalty can still be changed. */
export const N_RESULT_MS = 6000;
/** After the deciding round a little longer: a +2 or DNF on the last solve can still turn the game (user request). */
export const N_LAST_RESULT_MS = 10_000;
export const N_AFTER_PENALTY_MS = 3000;
/** A finished race can be looked at for this long. */
const N_END_MS = 10 * 60_000;
/** The last one missing gets this long (scramble, inspection, solve), several missing ones the longer time. */
const N_WAIT_LAST_MS = 60_000;
const N_WAIT_MS = 120_000;
/** A timer that has been running for longer was forgotten. */
export const N_RUNNING_MAX_MS = 10 * 60_000;

export interface Note {
  pid: string;
  name: string;
  text: string;
  /** Set: this game was won (or drawn, without a name). */
  sWinId?: string;
}

export interface People {
  isHere: (sPid: string) => boolean;
  /** The timer runs right now: nobody gets a DNF in the middle of a solve. */
  isRunning: (sPid: string) => boolean;
}

const eventName = (game: Game): string => getEvent(game.event).name;
export const winId = (game: Game): string => `game-${game.nId}`;

/** Puts a player out who leaves or is gone. A finished round still counts for them. */
export function dropPlayer(game: Game, sPid: string): void {
  const player = game.players.find((p) => p.pid === sPid);
  if (!player || player.nOut || player.bLeft) return;
  player.bLeft = true;
  if (!game.cur.bDone) player.nOut = game.nRound;
}

export function begin(game: Game, aNotes: Note[]): void {
  game.st = "solve";
  game.nRound = 1;
  game.cur = newRound(game.sNext);
  game.sNext = null;
  game.nUntil = null;
  const by = game.players.find((p) => p.pid === game.by) ?? game.players[0];
  if (game.type === "race" && by) aNotes.push({ pid: by.pid, name: by.name, text: `started a race in ${eventName(game)}` });
}

function openRound(game: Game, players: Player[]): void {
  game.aRounds = pastRounds(game);
  game.players = players.map((p) => (p.bLeft && !p.nOut ? { ...p, nOut: game.nRound } : p));
  game.nRound++;
  game.cur = newRound(game.sNext);
  game.sNext = null;
  game.st = "solve";
  game.nUntil = null;
  game.bLast = false;
}

/** The game goes on after it was stopped: a fresh round, with the points so far. */
export function resume(game: Game): void {
  game.bStopped = false;
  if (game.cur.bDone) return openRound(game, standing(game).players);
  game.cur = newRound(game.sNext);
  game.sNext = null;
  game.st = "solve";
  game.nUntil = null;
  game.bLast = false;
}

export function finish(game: Game, nNow: number, aNotes: Note[]): void {
  game.st = "end";
  game.nUntil = nNow + N_END_MS;
  const { winner } = standing(game);
  const player = game.players.find((p) => p.pid === winner);
  const sGame = `${game.type === "race" ? "race" : "Battle royale"} in ${eventName(game)}, ${game.players.length} people`;
  aNotes.push({ pid: player?.pid ?? "", name: player?.name ?? "", text: player ? `won the ${sGame}` : `Draw in the ${sGame}`, sWinId: winId(game) });
}

/** One step; true if something changed. null as `game.st` never happens: `cancel` says the race is off. */
function step(game: Game, people: People, nNow: number, aNotes: Note[]): boolean | "cancel" {
  const bTimeUp = game.nUntil !== null && nNow >= game.nUntil;
  if (game.st === "join") {
    const aHere = game.players.filter((p) => people.isHere(p.pid));
    const bGone = aHere.length < game.players.length;
    game.players = aHere;
    if (isLobby(game)) {
      // The next one in line opens the game when the host is gone.
      const sHost = aHere.some((p) => p.pid === game.by) ? game.by : (aHere[0]?.pid ?? game.by);
      const bNewHost = sHost !== game.by;
      game.by = sHost;
      return bGone || bNewHost;
    }
    if (!aHere.some((p) => p.pid === game.by)) return "cancel";
    const bOpen = game.aAsked.some((s) => people.isHere(s) && !game.aNo.includes(s) && !aHere.some((p) => p.pid === s));
    const bEnough = aHere.length >= N_MIN_PLAYERS.race;
    if (!bEnough && (!bOpen || bTimeUp)) return "cancel";
    if (bTimeUp) {
      begin(game, aNotes);
      return true;
    }
    if (!bOpen && game.nUntil !== null && game.nUntil > nNow + N_ANSWERED_MS) {
      game.nUntil = nNow + N_ANSWERED_MS;
      return true;
    }
    return bGone;
  }
  if (game.st === "end") return game.type === "race" && bTimeUp ? "cancel" : false;

  const aGone = game.players.filter((p) => !p.nOut && !p.bLeft && !people.isHere(p.pid));
  // Decided: who goes now takes the result along, it does not turn it.
  if (aGone.length > 0 && game.st === "result" && standing(game).bOver) {
    finish(game, nNow, aNotes);
    return true;
  }
  for (const p of aGone) dropPlayer(game, p.pid);
  if (game.st === "result") {
    if (!bTimeUp) return aGone.length > 0;
    const now = standing(game);
    if (now.bOver) finish(game, nNow, aNotes);
    else openRound(game, now.players);
    return true;
  }

  // Everyone else left in the middle of a round.
  if (standing(game).bOver) {
    finish(game, nNow, aNotes);
    return true;
  }
  const aMissing = missing(game);
  if (aMissing.length === 0) {
    game.cur.bDone = true;
    game.st = "result";
    game.nUntil = nNow + (standing(game).bOver ? N_LAST_RESULT_MS : N_RESULT_MS);
    return true;
  }
  if (Object.keys(game.cur.res).length === 0) return aGone.length > 0;
  if (bTimeUp) {
    const aIdle = aMissing.filter((p) => !people.isRunning(p.pid));
    for (const p of aIdle) game.cur.res[p.pid] = { id: "none", ms: 0, pen: "dnf" };
    return aIdle.length > 0;
  }
  const nSlowest = Math.max(...Object.values(game.cur.res).map((r) => r.ms), ...aMissing.map((p) => p.base?.ms ?? 0));
  if (aMissing.length === 1 && !game.bLast) {
    game.bLast = true;
    game.nUntil = Math.min(game.nUntil ?? Infinity, nNow + Math.max(N_WAIT_LAST_MS, nSlowest * 4));
    return true;
  }
  if (game.nUntil === null) {
    game.nUntil = nNow + Math.max(N_WAIT_MS, nSlowest * 6);
    return true;
  }
  return aGone.length > 0;
}

/** Moves the game on as far as it goes; changes `game` in place. Returns null when it is off. */
export function settle(game: Game, people: People, nNow: number, aNotes: Note[]): { game: Game | null; bChanged: boolean } {
  let bChanged = false;
  for (let i = 0; i < 6; i++) {
    const { by, players, st } = game;
    const result = step(game, people, nNow, aNotes);
    if (result === "cancel") {
      if (st === "join") aNotes.push({ pid: by, name: players.find((p) => p.pid === by)?.name ?? "", text: "asked for a race, but it did not start" });
      return { game: null, bChanged: true };
    }
    if (!result) break;
    bChanged = true;
  }
  return { game, bChanged };
}

/** Whether the player still has to solve the open round. */
export const mustSolve = (game: Game, sPid: string): boolean => game.st === "solve" && isIn(game, sPid) && !game.cur.res[sPid];
