import type { randomScrambleForEvent } from "cubing/scramble";
import type { TwistyPlayer } from "cubing/twisty";

/*
 * cubing.js is bundled separately with esbuild (scripts/build-cubing.mjs) and
 * loaded at runtime, because Turbopack cannot bundle its search worker.
 * The library itself runs scramble search in its own Web Worker.
 */

interface ScrambleModule {
  randomScrambleForEvent: typeof randomScrambleForEvent;
}
interface TwistyModule {
  TwistyPlayer: typeof TwistyPlayer;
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

export async function generateScramble(eventId: string): Promise<string> {
  const mod = await loadOnce(() => pScramble, (p) => (pScramble = p), S_SCRAMBLE_URL);
  const alg = await mod.randomScrambleForEvent(eventId);
  return alg.toString();
}

export function loadTwisty(): Promise<TwistyModule> {
  return loadOnce(() => pTwisty, (p) => (pTwisty = p), S_TWISTY_URL);
}
