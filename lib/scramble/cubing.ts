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
import { M_3X3_PART, parityPrefix } from "./bigCube";
import { randomBldState } from "./bldScrambles";
import { easyCrossState, M_SUBSETS, random2gllState, random2x2State, randomSubsetState, type CubeState, type Subset2x2Id } from "./subsets";
import { longScramble2x2, scramble2x2 } from "./solve2x2";
import { joinRelay, relayParts } from "./relay";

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
let worker: Worker | null = null;
let nNextRequest = 0;
const M_PENDING = new Map<number, { resolve: (s: string) => void; reject: (e: Error) => void }>();

/** Square-1 and FTO types and the searched step scrambles (sType: the queue key): their solvers need up to seconds, so they run in a module worker. */
function workerScramble(sKind: "square1" | "square1case" | "fto" | "steps", sType: string): Promise<string> {
  if (!worker) {
    const created = new Worker(S_SOLVER_WORKER_URL, { type: "module" });
    created.onmessage = (event: MessageEvent<{ nId: number; sScramble?: string; sError?: string }>) => {
      const pending = M_PENDING.get(event.data.nId);
      M_PENDING.delete(event.data.nId);
      if (event.data.sScramble !== undefined) pending?.resolve(event.data.sScramble);
      else pending?.reject(new Error(event.data.sError ?? "Solver worker failed"));
    };
    created.onerror = (event) => {
      // A broken worker fails every open request; the next request starts a new one.
      for (const pending of M_PENDING.values()) pending.reject(new Error(event.message || "Solver worker failed"));
      M_PENDING.clear();
      worker = null;
    };
    worker = created;
  }
  const nId = nNextRequest++;
  return new Promise((resolve, reject) => {
    M_PENDING.set(nId, { resolve, reject });
    worker?.postMessage({ nId, sKind, sType });
  });
}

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

export function loadTwisty(): Promise<TwistyModule> {
  return loadOnce(() => pTwisty, (p) => (pTwisty = p), S_TWISTY_URL);
}

/** A scramble for an Alg Trainer case: random-state (3x3x3, 2x2x2 corners, Pyraminx, Skewb), another way to the case (Square-1) or the set-up (5x5, FTO). */
export async function scrambleForCase(setup: CaseSetup): Promise<string> {
  if ("sScramble" in setup) return setup.sScramble;
  if (setup.puzzle === "sq1") return workerScramble("square1case", setup.sSetup);
  const mod = await loadOnce(() => pScramble, (p) => (pScramble = p), S_SCRAMBLE_URL);
  if (setup.puzzle === "222") return scramble2x2(setup.corners);
  if (setup.puzzle === "pyram") return mod.scrambleForPyraminxState(setup.state);
  if (setup.puzzle === "skewb") return mod.scrambleForSkewbAlg(setup.sAlg);
  return mod.scrambleFor3x3x3State(setup.state);
}
