/** The groups of the top level (account row and list); the open one is the URL hash, so Back closes it. */
export type Group = "sync" | "general" | "appearance" | "bluetooth" | "about";

export const A_GROUPS: readonly { id: Group; sTitle: string }[] = [
  { id: "sync", sTitle: "WCA Sync" },
  { id: "general", sTitle: "General" },
  { id: "appearance", sTitle: "Appearance" },
  { id: "bluetooth", sTitle: "Bluetooth" },
  { id: "about", sTitle: "About" },
];

export function subscribeHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function getGroup(): Group | null {
  return A_GROUPS.find((g) => `#${g.id}` === window.location.hash)?.id ?? null;
}

/** Cleanup of the settings page: a group reached later by the browser's Back was not opened by a card. */
export function forgetOpenedFromCards() {
  bOpenedFromCards = false;
}

/** Set when a card opened the group, so the back button can return with history.back(). */
let bOpenedFromCards = false;

export function openGroup(id: Group) {
  bOpenedFromCards = true;
  window.location.hash = id;
}

export function closeGroup() {
  if (bOpenedFromCards) {
    bOpenedFromCards = false;
    window.history.back();
    return;
  }
  // Opened by a link or reload: no entry of the card page to go back to.
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
