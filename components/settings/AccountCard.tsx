"use client";
import Link from "next/link";
import { signIn, signOut } from "next-auth/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getAccount, getServerAccount, getServerSyncStatus, getSyncEngine, getSyncStatus, subscribeAccount, subscribeSyncStatus } from "@/lib/sync/client";
import type { SyncStatus } from "@/lib/sync/engine";

const M_STATUS: Record<SyncStatus, string> = {
  off: "Not syncing",
  syncing: "Syncing...",
  synced: "Synced",
  pending: "Changes waiting to sync",
  offline: "Offline: changes sync when you are back online",
  error: "Sync failed, retrying",
  full: "Sync limit reached: new solves stay on this device for now. The Timeroni team sees this and can raise the limit.",
};

/**
 * Optional WCA account (spec, Phase 6): sign in to back up and sync sessions, solves and settings
 * between devices. Without it everything stays on this device. Only WCA ID, name and avatar are kept.
 */
export function AccountCard() {
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const sync = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getServerSyncStatus);
  const [bBusy, setBusy] = useState(false);
  const [sError, setError] = useState<string | null>(null);
  // "Sync now" of the sync nudge opens /settings?highlight=sync: scroll here, ring the card, pulse the button.
  const [bHighlight, setHighlight] = useState(false);
  const elCard = useRef<HTMLElement>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("highlight") !== "sync") return;
    // The query is only known in the browser (static page), so the highlight starts after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHighlight(true);
    const bReduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    elCard.current?.scrollIntoView({ block: "center", behavior: bReduce ? "auto" : "smooth" });
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.hash);
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (account.status === "loading") body = <p className="py-2 text-muted">Checking account...</p>;
  else if (account.status === "unknown") body = <p className="py-2 text-muted">Offline: your times are saved on this device and sync later.</p>;
  else if (!account.bConfigured) body = <p className="py-2 text-muted">Sign-in is not available yet. Everything stays on this device.</p>;
  else if (!account.user)
    body = (
      <div className="flex flex-col gap-3 py-2">
        <p className="text-muted">Optional: sign in with your WCA account to back up your times and use them on other devices. Without signing in, everything stays on this device.</p>
        <button
          type="button"
          disabled={bBusy}
          data-testid="wca-sign-in"
          className={`self-start rounded-lg bg-accent px-4 py-2 font-semibold text-white disabled:opacity-60${bHighlight ? " sync-pulse" : ""}`}
          onClick={() => void run(() => signIn("wca", { redirectTo: "/settings#general" }))}
        >
          Sign in with WCA
        </button>
        {sync.sError && <p className="text-sm text-holding">{sync.sError}</p>}
      </div>
    );
  else {
    const user = account.user;
    body = (
      <div className="flex flex-col gap-3 py-2">
        <div className="flex items-center gap-3">
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- external WCA avatar (no image optimisation needed for a 40 px thumbnail)
            <img src={user.image} alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span aria-hidden="true" className="h-10 w-10 rounded-full bg-surface-2" />
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold" data-testid="account-name">
              {user.name}
            </p>
            {user.wcaId && <p className="text-sm text-muted">{user.wcaId}</p>}
          </div>
        </div>
        <p className="text-sm" role="status" data-testid="sync-status">
          {M_STATUS[sync.status]}
          {sync.sError && sync.status === "error" ? `: ${sync.sError}` : ""}
        </p>
        <div className="flex gap-2">
          <button type="button" disabled={sync.status === "syncing"} className="rounded-lg bg-surface-2 px-3 py-1.5 font-semibold text-accent-text disabled:opacity-60" onClick={() => void getSyncEngine().run()}>
            Sync Now
          </button>
          {user.bAdmin && (
            <Link href="/admin" className="rounded-lg bg-surface-2 px-3 py-1.5 font-semibold text-accent-text">
              Admin
            </Link>
          )}
          <button
            type="button"
            disabled={bBusy}
            className="rounded-lg px-3 py-1.5 font-semibold text-holding disabled:opacity-60"
            onClick={() =>
              void run(async () => {
                getSyncEngine().setUser(null);
                await signOut({ redirectTo: "/settings#general" });
              })
            }
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <section
      ref={elCard}
      className={`rounded-2xl bg-surface p-4${bHighlight ? " outline-2 outline-accent-text" : ""}`}
      aria-label="Account"
      data-testid="account-card"
      data-highlight={bHighlight ? "" : undefined}
    >
      <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">Account</h2>
      {body}
      {sError && (
        <p role="alert" className="text-sm text-holding">
          {sError}
        </p>
      )}
    </section>
  );
}
