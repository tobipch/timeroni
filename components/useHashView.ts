"use client";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

/*
 * A sub view of a page (open tool, Times trash or selection) kept in the URL hash, so the system Back
 * (Android back gesture, iOS edge swipe in the browser) closes the view instead of leaving the page.
 * Same pattern as the settings groups (components/settings/settingsGroup.ts).
 */

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

const getHash = () => window.location.hash.slice(1);
const getServerHash = () => "";

/** Removes the hash without a new history entry (view reached by a link or reload, or replaced). */
function clearHash(): void {
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/** Shows a view without a new history entry (deep links: Back then leaves the page as before). */
export function replaceHash(sId: string): void {
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${sId}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/**
 * The open view (one of aIds) and open / close. close() goes back in the history when open() added
 * the entry, so the page's own close button and the system Back behave the same.
 */
export function useHashView<T extends string>(aIds: readonly T[]): { view: T | null; open: (id: T) => void; close: () => void } {
  const sHash = useSyncExternalStore(subscribe, getHash, getServerHash);
  const view = (aIds as readonly string[]).includes(sHash) ? (sHash as T) : null;
  const bPushedRef = useRef(false);
  // A view the user left with Back (or never opened here) has no entry of ours any more.
  useEffect(() => {
    if (view === null) bPushedRef.current = false;
  }, [view]);
  const open = useCallback((id: T) => {
    if (getHash() === id) return;
    // Switching between views replaces the entry: one Back still returns to the page itself.
    if (bPushedRef.current) {
      replaceHash(id);
      return;
    }
    bPushedRef.current = true;
    window.location.hash = id;
  }, []);
  const close = useCallback(() => {
    if (!(aIds as readonly string[]).includes(getHash())) return;
    if (bPushedRef.current) {
      bPushedRef.current = false;
      window.history.back();
      return;
    }
    clearHash();
    // aIds is a module constant at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { view, open, close };
}
