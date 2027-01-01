import { errorCode } from "./protocol";

/*
 * Known error numbers in plain words (admin page). A number cannot be turned back into its text, so the texts
 * are hashed here the way the device does it. Two messages can share a number (10,000 numbers): a hint, no proof.
 */

/** Safari's messages when its connection to IndexedDB is gone. */
const A_LOST = [
  "Connection to Indexed Database server lost. Refresh the page to try again",
  "Attempt to get a record from database without an in-progress transaction",
  "Attempt to get all index records from database without an in-progress transaction",
];

/** The forms in which Dexie passes a message on: the error itself, and every access after a failed opening. */
const dexieForms = (sMessage: string): string[] => {
  const sInner = `${sMessage}\n UnknownError: ${sMessage}`;
  return [sInner, `UnknownError ${sInner}`, `UnknownError: ${sInner}`, `DatabaseClosedError: UnknownError ${sInner}`, `OpenFailedError: UnknownError ${sInner}`];
};

const A_KNOWN: readonly (readonly [string, readonly string[]])[] = [
  ["Connection to the local database lost", A_LOST.flatMap(dexieForms).flatMap((s) => [s, `Sync failed: ${s}`])],
  ["Local database: transaction aborted", ["Transaction aborted", "Sync failed: Transaction aborted", "AbortError: Transaction aborted"]],
  ["Server answered with an error", ["Error: HTTP 500", "Sync failed: HTTP 500", "Account status unavailable: HTTP 500"]],
  [
    "Network connection failed",
    ["Load failed", "Failed to fetch"].flatMap((s) => [s, `TypeError: ${s}`, `Sync failed: ${s}`, `Account status unavailable: ${s}`]),
  ],
  [
    "No answer in time",
    ["Sync failed: Fetch is aborted", "Account status unavailable: Fetch is aborted", "AbortError: Fetch is aborted", "Sync failed: No answer after 60 s", "Account status unavailable: No answer after 20 s", "TimeoutError: No answer after 30 s"],
  ],
  ["Offline version not installed", ["Service worker installation failed; offline mode is not available. It is retried on the next visit."]],
  ["Script error without details (the browser hides them)", ["Script error."]],
];

const M_KNOWN = new Map(A_KNOWN.flatMap(([sText, aMessages]) => aMessages.map((sMessage) => [errorCode(sMessage), sText] as const)));

export function knownError(nCode: number): string | undefined {
  return M_KNOWN.get(nCode);
}
