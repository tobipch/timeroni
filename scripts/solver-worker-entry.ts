// Bundled by scripts/build-cubing.mjs into public/vendor/cubing/solver-worker.js (module worker): solvers
// that need up to seconds for one scramble run here, off the main thread. Square-1: own solver
// (lib/scramble/square1.ts); FTO: Chen Shuang's solver (MIT, scripts/vendor/fto-cs0x7f.ts); Skewb / 4x4x4
// step scrambles: own search (lib/scramble/stepSearch.ts). The Solver tool's searches run here too.
import { randomFtoState, type FtoTypeId } from "../lib/scramble/fto";
import { square1Scramble, type Square1TypeId } from "../lib/scramble/square1";
import { searchedStepScramble } from "../lib/scramble/stepSearch";
import { solveRow, type SolverQuery } from "../lib/solver/solveRow";
import { solveFtoState } from "./vendor/fto-cs0x7f";

function ftoScramble(sType: FtoTypeId): string {
  // As csTimer: a state solved within a few moves (or solved up to a rotation) is drawn again.
  for (;;) {
    const state = randomFtoState(sType);
    const sScramble = solveFtoState(state.cp, state.co, state.ep, state.uf, state.rl) as string;
    if (sScramble.trim().split(/\s+/).length > 3) return sScramble;
  }
}

type Request =
  | { nId: number; sKind: "square1"; sType: Square1TypeId }
  | { nId: number; sKind: "fto"; sType: FtoTypeId }
  // Skewb / 4x4x4 step scrambles (lib/scramble/stepSearch.ts); sType is the queue key.
  | { nId: number; sKind: "steps"; sType: string }
  | { nId: number; sKind: "solve"; query: SolverQuery };

self.onmessage = (event: MessageEvent<Request>) => {
  const request = event.data;
  try {
    if (request.sKind === "solve") {
      self.postMessage({ nId: request.nId, result: solveRow(request.query) });
      return;
    }
    const result =
      request.sKind === "square1" ? square1Scramble(request.sType) : request.sKind === "fto" ? ftoScramble(request.sType) : searchedStepScramble(request.sType);
    self.postMessage({ nId: request.nId, result });
  } catch (error) {
    // Reported to the page, which rejects the request (the scramble queue retries).
    self.postMessage({ nId: request.nId, sError: String(error) });
  }
};
