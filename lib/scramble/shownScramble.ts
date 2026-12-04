/**
 * The scramble the timer shows right now (queue key + text), kept for the Solver tool, which opens on
 * another route after the timer has unmounted. sessionStorage: survives the route change and a reload,
 * not shared with other tabs.
 */
const S_KEY = "timeroni.shownScramble";

export interface ShownScramble {
  sKey: string;
  sScramble: string;
}

export function setShownScramble(value: ShownScramble): void {
  try {
    sessionStorage.setItem(S_KEY, JSON.stringify(value));
  } catch (error) {
    // Storage blocked: the Solver then starts with an empty field.
    console.warn("Shown scramble not kept", error);
  }
}

export function getShownScramble(): ShownScramble | null {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(S_KEY) ?? "null");
    if (typeof raw === "object" && raw !== null && "sKey" in raw && "sScramble" in raw && typeof raw.sKey === "string" && typeof raw.sScramble === "string") {
      return { sKey: raw.sKey, sScramble: raw.sScramble };
    }
  } catch (error) {
    console.warn("Shown scramble not readable", error);
  }
  return null;
}
