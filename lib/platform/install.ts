import { detectInstallTarget, type InstallTarget } from "./installTarget";

/** Chrome / Edge only; not in the DOM typings. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface InstallState {
  /** The browser offered its install dialog (beforeinstallprompt); a tap can open it. */
  bCanPrompt: boolean;
  /** Installed during this visit (appinstalled). */
  bInstalledNow: boolean;
}

let deferred: BeforeInstallPromptEvent | null = null;
let state: InstallState = { bCanPrompt: false, bInstalledNow: false };
const SERVER_STATE: InstallState = { bCanPrompt: false, bInstalledNow: false };
const listeners = new Set<() => void>();

function set(patch: Partial<InstallState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

// Registered when the module loads (before hydration): Chrome may fire the event early, and it fires
// only once per page load.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    // Our own banner offers the dialog; Chrome's mini bar would ask a second time.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    set({ bCanPrompt: true });
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    set({ bCanPrompt: false, bInstalledNow: true });
  });
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getInstallState = (): InstallState => state;
export const getServerInstallState = (): InstallState => SERVER_STATE;

/** Opens the browser's install dialog; must run inside a tap (Chrome refuses it otherwise). */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferred;
  if (!event) return "unavailable";
  // The event can be used once; Chrome sends a new one later if the user declines.
  deferred = null;
  set({ bCanPrompt: false });
  await event.prompt();
  return (await event.userChoice).outcome;
}

let target: InstallTarget | null = null;

/** The device's install target (fixed for the visit, so it is computed once). */
export function getInstallTarget(): InstallTarget {
  if (!target) {
    const nav = navigator as Navigator & { standalone?: boolean };
    target = detectInstallTarget({
      sUa: navigator.userAgent,
      sPlatform: navigator.platform,
      nMaxTouchPoints: navigator.maxTouchPoints,
      bStandalone: nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches,
    });
  }
  return target;
}

export const getServerInstallTarget = (): InstallTarget => ({ kind: "none" });
