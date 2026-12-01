// Bundled by scripts/build-cubing.mjs into public/vendor/cubing/square1-worker.js (module worker):
// the own Square-1 solver (lib/scramble/square1.ts) needs up to a second or so, off the main thread.
import { square1Scramble, type Square1TypeId } from "../lib/scramble/square1";

self.onmessage = (event: MessageEvent<{ nId: number; sType: Square1TypeId }>) => {
  const { nId, sType } = event.data;
  try {
    self.postMessage({ nId, sScramble: square1Scramble(sType) });
  } catch (error) {
    // Reported to the page, which rejects the request (the scramble queue retries).
    self.postMessage({ nId, sError: String(error) });
  }
};
