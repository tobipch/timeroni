import type { randomScrambleForEvent } from "cubing/scramble";
import type { TwistyPlayer } from "cubing/twisty";
import type { CaseSetup } from "@/lib/algs/sets";
import { parseScrambleKey } from "./scrambleTypes";
import { bigMethodScramble, bld5Scramble, randomMoveScramble } from "./bigCubeMethods";
import { randomClockScramble } from "./clock";
import { moveSubsetScramble } from "./moveScrambles";
import { randomPyraminxState, type PyraminxState } from "./pyraminx";
import { randomSkewbWalk } from "./skewb";
import { randomMegaminxState, type MegaminxState } from "./megaminx";
import type { LayerVariant } from "@/lib/solver/firstSteps";
import type { SolverQuery, SolverRow } from "@/lib/solver/solveRow";
import { M_3X3_PART, parityPrefix } from "./bigCube";
import { randomBldState } from "./bldScrambles";
import { easyCrossState, M_SUBSETS, random2gllState, random2x2State, randomSubsetState, type CubeState, type Subset2x2Id } from "./subsets";
import { longScramble2x2, scramble2x2 } from "./solve2x2";
import { joinRelay, relayParts } from "./relay";
import { toolStash } from "./scrambleStash";

/*
 * cubing.js is bundled separately with esbuild (scripts/build-cubing.mjs) and
 * loaded at runtime, because Turbopack cannot bundle its search worker.
 * The library itself runs scramble search in its own Web Worker.
 */

interface ScrambleModule {
  randomScrambleForEvent: typeof randomScrambleForEvent;
  /** scripts/cubing-scramble-entry.ts: scramble for a 3x3x3 state (edges and corners, centers solved). */
  scrambleFor3x3x3State: (data: CubeState) => Promise<string>;
  scrambleForPyraminxState: (state: PyraminxState) => Promise<string>;
  scrambleForSkewbAlg: (sAlg: string) => Promise<string>;
  scrambleForMegaminxState: (state: MegaminxState) => Promise<string>;
}
interface TwistyModule {
  TwistyPlayer: typeof TwistyPlayer;
  /** scripts/cubing-twisty-entry.ts: the 2D drawing as SVG markup, null for puzzles without one. */
  scrambleSvg: (sPuzzle: string, sScramble: string) => Promise<string | null>;
}

const S_SCRAMBLE_URL = "/vendor/cubing/scramble.js";
const S_TWISTY_URL = "/vendor/cubing/twisty.js";

let pScramble: Promise<ScrambleModule> | null = null;
let pTwisty: Promise<TwistyModule> | null = null;

function nativeImport<T>(sUrl: string): Promise<T> {
  return import(/* webpackIgnore: true */ /* turbopackIgnore: true */ sUrl) as Promise<T>;
}

/** Loads a module once; a failed load is forgotten so the next call retries. */
function loadOnce<T>(get: () => Promise<T> | null, set: (p: Promise<T> | null) => void, sUrl: string): Promise<T> {
  const pExisting = get();
  if (pExisting) return pExisting;
  const p = nativeImport<T>(sUrl).catch((error: unknown) => {
    set(null);
    throw error;
  });
  set(p);
  return p;
}

const S_SOLVER_WORKER_URL = "/vendor/cubing/solver-worker.js";
type WorkerRequest = { sKind: "square1" | "fto" | "steps"; sType: string } | { sKind: "solve"; query: SolverQuery };

let nNextRequest = 0;

/** The solver worker, started on the first request; T is what its requests answer. */
class SolverWorker<T> {
  private worker: Worker | null = null;
  private mPending = new Map<number, { resolve: (result: T) => void; reject: (e: Error) => void }>();

  ask(request: WorkerRequest): Promise<T> {
    this.worker ??= this.start();
    const { worker } = this;
    const nId = nNextRequest++;
    return new Promise((resolve, reject) => {
      this.mPending.set(nId, { resolve, reject });
      worker.postMessage({ nId, ...request });
    });
  }

  private start(): Worker {
    const created = new Worker(S_SOLVER_WORKER_URL, { type: "module" });
    created.onmessage = (event: MessageEvent<{ nId: number; result?: T; sError?: string }>) => {
      const pending = this.mPending.get(event.data.nId);
      this.mPending.delete(event.data.nId);
      if (event.data.result !== undefined) pending?.resolve(event.data.result);
      else pending?.reject(new Error(event.data.sError ?? "Solver worker failed"));
    };
    created.onerror = (event) => {
      // A broken worker fails every open request; the next request starts a new one.
      for (const pending of this.mPending.values()) pending.reject(new Error(event.message || "Solver worker failed"));
      this.mPending.clear();
      this.worker = null;
    };
    return created;
  }
}

const scrambleWorker = new SolverWorker<string>();
/** Of its own: a scramble search of seconds must not hold up the Solver tool, nor the other way round. */
const solveWorker = new SolverWorker<SolverRow>();

/** Square-1 and FTO types and the searched step scrambles (sType: the queue key): their solvers need up to seconds, so they run in a module worker. */
const workerScramble = (sKind: "square1" | "fto" | "steps", sType: string): Promise<string> => scrambleWorker.ask({ sKind, sType });

/** Solver tool: the shortest solution of a step for one colour. */
export const solveInWorker = (query: SolverQuery): Promise<SolverRow> => solveWorker.ask({ sKind: "solve", query });

/** A 2x2x2 scramble in R, U, F; random states (WCA, "Optimal") get 11 moves as WCA scrambles, the cases their shortest. */
function random2x2Scramble(sId: Subset2x2Id): string {
  const state = random2x2State(sId);
  return sId === "o222" ? longScramble2x2(state) : scramble2x2(state);
}

/** A scramble for a queue key: "333" (WCA random state) or "333:pll" (a subset, lib/scramble/subsets.ts). */
export async function generateScramble(sKey: string): Promise<string> {
  const mod = await loadOnce(() => pScramble, (p) => (pScramble = p), S_SCRAMBLE_URL);
  const { sEvent, type } = parseScrambleKey(sKey);
  if (type?.kind === "3x3x3") return mod.scrambleFor3x3x3State(randomSubsetState(M_SUBSETS[type.id]));
  if (type?.kind === "2x2x2") return random2x2Scramble(type.id);
  if (type?.kind === "moves") return moveSubsetScramble(type.id);
  if (type?.kind === "bigmethod") return bigMethodScramble(type.id, Number(sEvent[0]));
  if (type?.kind === "pyraminx") return mod.scrambleForPyraminxState(randomPyraminxState(type.id));
  if (type?.kind === "bld") {
    const state = randomBldState(type.spec);
    if (!state) throw new Error("No cube state meets the BLD helper conditions");
    // A solved state (allowed by some conditions) still needs a scramble to show, as csTimer does.
    return (await mod.scrambleFor3x3x3State(state)) || "U U'";
  }
  if (type?.kind === "bigll") {
    const s3x3 = await mod.scrambleFor3x3x3State(randomSubsetState(M_3X3_PART[type.id]));
    return `${parityPrefix()} ${s3x3}`.trim();
  }
  if (type?.kind === "fto") return workerScramble("fto", type.id);
  if (type?.kind === "megaminx") return mod.scrambleForMegaminxState(randomMegaminxState(type.id));
  if (type?.kind === "square1") return workerScramble("square1", type.id);
  if (type?.kind === "skewb") return mod.scrambleForSkewbAlg(randomSkewbWalk(type.id));
  if (type?.kind === "2gll") return mod.scrambleFor3x3x3State(random2gllState());
  if (type?.kind === "easy") {
    // Easy cross: 2-4 placing turns; easy xcross: 3-5.
    const bX = type.id === "easyxc";
    return mod.scrambleFor3x3x3State(easyCrossState((bX ? 3 : 2) + Math.floor(Math.random() * 3), bX));
  }
  if (type?.kind === "steps") {
    // Loaded on demand: the step tables are not needed by anything else on the timer.
    const { puzzle, spec } = type;
    if (puzzle === "skewb") return mod.scrambleForSkewbAlg(await workerScramble("steps", sKey));
    if (puzzle === "444") return workerScramble("steps", sKey);
    const nMoves = spec.aMoves[Math.floor(Math.random() * spec.aMoves.length)] ?? 1;
    const sNone = `No ${puzzle} step state in ${nMoves} moves found`;
    if (puzzle === "pyram") {
      const state = (await import("./stepPyraminx")).vStepState(spec.colours === "cn", nMoves);
      if (!state) throw new Error(sNone);
      return mod.scrambleForPyraminxState(state);
    }
    const steps = await import("./stepCubes");
    if (puzzle === "222") {
      const corners = steps.layerStepCorners(spec.aSteps as LayerVariant[], spec.colours, nMoves);
      if (!corners) throw new Error(sNone);
      return scramble2x2(corners);
    }
    const state = steps.crossStepState(spec.colours, nMoves);
    if (!state) throw new Error(sNone);
    return mod.scrambleFor3x3x3State(state);
  }
  if (type?.kind === "relay") {
    const aParts = relayParts(type.id);
    return joinRelay(aParts, await Promise.all(aParts.map((e) => generateScramble(e))));
  }
  if (sEvent === "222") return random2x2Scramble("o222");
  if (sEvent === "555" || sEvent === "666" || sEvent === "777") return randomMoveScramble(Number(sEvent[0]));
  if (sEvent === "555bf") return bld5Scramble();
  if (sEvent === "clock") return randomClockScramble();
  // MultiBLD attempts are made of 3BLD scrambles (one per cube).
  const alg = await mod.randomScrambleForEvent(sEvent === "333mbf" ? "333bf" : sEvent);
  return alg.toString();
}

/** For the tools: one prepared by the timer if there is any (it is used up), else a new search. */
export async function preparedScramble(sKey: string): Promise<string> {
  return toolStash.take(sKey) ?? generateScramble(sKey);
}

export function loadTwisty(): Promise<TwistyModule> {
  return loadOnce(() => pTwisty, (p) => (pTwisty = p), S_TWISTY_URL);
}

/** A scramble for an Alg Trainer case: random-state (3x3x3, 2x2x2 corners, Pyraminx, Skewb) or the set-up (5x5, FTO, Square-1). */
export async function scrambleForCase(setup: CaseSetup): Promise<string> {
  if ("sScramble" in setup) return setup.sScramble;
  const mod = await loadOnce(() => pScramble, (p) => (pScramble = p), S_SCRAMBLE_URL);
  if (setup.puzzle === "222") return scramble2x2(setup.corners);
  if (setup.puzzle === "pyram") return mod.scrambleForPyraminxState(setup.state);
  if (setup.puzzle === "skewb") return mod.scrambleForSkewbAlg(setup.sAlg);
  return mod.scrambleFor3x3x3State(setup.state);
}
