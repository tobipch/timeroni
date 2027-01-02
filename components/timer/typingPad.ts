import { useSyncExternalStore } from "react";

/** Touch devices get the app's own keys in typing mode; "low": little height, so no scramble image beside them. */
type TypingPad = "none" | "full" | "low";

const S_TOUCH = "(pointer: coarse)";
const S_LOW = "(max-height: 740px)";

function subscribe(listener: () => void): () => void {
  const aQueries = [matchMedia(S_TOUCH), matchMedia(S_LOW)];
  for (const query of aQueries) query.addEventListener("change", listener);
  return () => {
    for (const query of aQueries) query.removeEventListener("change", listener);
  };
}
const read = (): TypingPad => (!matchMedia(S_TOUCH).matches ? "none" : matchMedia(S_LOW).matches ? "low" : "full");

export const useTypingPad = (): TypingPad => useSyncExternalStore(subscribe, read, () => "none");
