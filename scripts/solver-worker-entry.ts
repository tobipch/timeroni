// Bundled by scripts/build-cubing.mjs into public/vendor/cubing/solver-worker.js (module worker): solvers
// that need up to seconds for one scramble run here, off the main thread. Square-1: own solver
// (lib/scramble/square1.ts); FTO: Chen Shuang's solver (MIT, scripts/vendor/fto-cs0x7f.ts).
import { randomFtoState, type FtoTypeId } from "../lib/scramble/fto";
import { square1Scramble, type Square1TypeId } from "../lib/scramble/square1";
import { solveFtoState } from "./vendor/fto-cs0x7f";

function ftoScramble(sType: FtoTypeId): string {
  // As csTimer: a state solved within a few moves (or solved up to a rotation) is drawn again.
  for (;;) {
    const state = randomFtoState(sType);
    const sScramble = solveFtoState(state.cp, state.co, state.ep, state.uf, state.rl) as string;
    if (sScramble.trim().split(/\s+/).length > 3) return sScramble;
  }
}

type Request = { nId: number; sKind: "square1"; sType: Square1TypeId } | { nId: number; sKind: "fto"; sType: FtoTypeId };

self.onmessage = (event: MessageEvent<Request>) => {
  const request = event.data;
  try {
    const sScramble = request.sKind === "square1" ? square1Scramble(request.sType) : ftoScramble(request.sType);
    self.postMessage({ nId: request.nId, sScramble });
  } catch (error) {
    // Reported to the page, which rejects the request (the scramble queue retries).
    self.postMessage({ nId: request.nId, sError: String(error) });
  }
};
