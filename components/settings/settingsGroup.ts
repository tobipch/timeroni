/** The groups of the top level (account row and list); the open one is the URL hash, so Back closes it. */
import { A_TOOL_KEYS, type ToolKey } from "@/lib/tutorials/toolIds";

export type Group =
  | "sync"
  | "general"
  | "appearance"
  | "bluetooth"
  | "stackmat"
  | "updates"
  | "tutorials"
  | "gestures"
  | "tutorial-basics"
  | "tutorial-advanced"
  | "tutorial-setup"
  | `tutorial-tool-${ToolKey}`
  | "about";

/** parent: the page Back returns to (none = the Settings list). */
export const A_GROUPS: readonly { id: Group; sTitle: string; parent?: Group }[] = [
  { id: "sync", sTitle: "Account" },
  { id: "general", sTitle: "General" },
  { id: "appearance", sTitle: "Appearance" },
  { id: "bluetooth", sTitle: "Bluetooth" },
  { id: "stackmat", sTitle: "Stackmat" },
  { id: "updates", sTitle: "Updates" },
  { id: "tutorials", sTitle: "Tutorials" },
  { id: "gestures", sTitle: "Gestures", parent: "tutorials" },
  { id: "tutorial-basics", sTitle: "Tutorials", parent: "tutorials" },
  { id: "tutorial-advanced", sTitle: "Tutorials", parent: "tutorials" },
  { id: "tutorial-setup", sTitle: "Tutorials", parent: "tutorials" },
  ...A_TOOL_KEYS.map((sKey) => ({ id: `tutorial-tool-${sKey}` as const, sTitle: "Tutorials", parent: "tutorials" as const })),
  { id: "about", sTitle: "About" },
];

function parentOf(id: Group): Group | null {
  return A_GROUPS.find((g) => g.id === id)?.parent ?? null;
}

export function subscribeHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function getGroup(): Group | null {
  return A_GROUPS.find((g) => `#${g.id}` === window.location.hash)?.id ?? null;
}

/** Cleanup of the settings page: a group reached later by the browser's Back was not opened by a card. */
export function forgetOpenedFromCards() {
  nOpenedFromCards = 0;
  bReplaced = false;
  bFromPage = false;
}

/** How many groups in a row a card opened (Tutorials > Gestures is two), so Back can use history.back(). */
let nOpenedFromCards = 0;

export function openGroup(id: Group) {
  nOpenedFromCards++;
  window.location.hash = id;
}

/** Another page (the timer's Setup banner) opens a group: Back returns to that page. Call before navigating. */
export function markOpenedFromPage() {
  nOpenedFromCards = 1;
  bReplaced = false;
  bFromPage = true;
}

/**
 * Swaps the open page for another group (Setup's "Set up WCA Sync", "Watch Basics"): the history entry is
 * replaced. A top-level group's Back then skips the page that is left too and returns to the Settings list;
 * a sibling (Setup -> Basics) returns to the same page the left one would have.
 */
export function replaceGroup(id: Group) {
  const current = getGroup();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}#${id}`);
  bReplaced = !current || parentOf(current) !== parentOf(id);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

let bReplaced = false;
let bFromPage = false;

export function closeGroup() {
  if (bReplaced) {
    bReplaced = false;
    if (nOpenedFromCards >= 2) {
      nOpenedFromCards -= 2;
      window.history.go(-2);
      return;
    }
    if (bFromPage && nOpenedFromCards === 1) {
      // Opened from the timer: back to it.
      nOpenedFromCards = 0;
      bFromPage = false;
      window.history.back();
      return;
    }
    // The page before was opened by a link or reload: go to the Settings list in place.
    nOpenedFromCards = 0;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    return;
  }
  if (nOpenedFromCards > 0) {
    nOpenedFromCards--;
    if (nOpenedFromCards === 0) bFromPage = false;
    window.history.back();
    return;
  }
  // Opened by a link or reload: no entry of the card page to go back to; go to the parent page.
  const group = getGroup();
  const parent = group ? parentOf(group) : null;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + (parent ? `#${parent}` : ""));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
