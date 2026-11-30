"use client";
import { useState } from "react";
import { getDataStore, useData } from "@/lib/data/client";
import { useServiceWorker } from "./useServiceWorker";

const S_BANNER = "pointer-events-auto mx-auto flex w-full max-w-xl items-center gap-3 rounded-xl px-4 py-3 text-sm shadow-lg";

/** Storage problems are always visible (but hidden during a solve). */
export function DataBanners() {
  const data = useData();
  const { bUpdateReady, applyUpdate } = useServiceWorker();
  const [nDismissedQuarantine, setDismissedQuarantine] = useState(0);

  if (data.status === "failed") {
    return (
      <div role="alert" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-bg p-6 text-center">
        <h1 className="text-xl font-semibold">Storage unavailable</h1>
        <p className="max-w-md text-muted">
          Timeroni could not open its database ({data.sFatalError}). Solves cannot be saved. Private browsing or
          blocked site data can cause this.
        </p>
        <button type="button" className="rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }

  const nPending = data.pending.length;
  // The quarantine notice can be dismissed; it returns if more invalid records show up.
  const nQuarantine = data.quarantine.length > nDismissedQuarantine ? data.quarantine.length : 0;
  if (nPending === 0 && !data.sWriteError && nQuarantine === 0 && !bUpdateReady) return null;

  return (
    <div className="app-banners pointer-events-none fixed inset-x-0 top-0 z-40 flex flex-col gap-2 px-3 pt-[calc(env(safe-area-inset-top)+8px)]">
      {bUpdateReady && (
        <div role="status" className={`${S_BANNER} bg-surface-2`} data-testid="update-banner">
          <span className="flex-1">A new version of Timeroni is available.</span>
          <button type="button" className="rounded-md bg-accent px-3 py-1 font-semibold text-white" onClick={applyUpdate}>
            Reload
          </button>
        </div>
      )}
      {nPending > 0 && (
        <div role="alert" className={`${S_BANNER} bg-holding text-white`} data-testid="pending-banner">
          <span className="flex-1">
            {nPending === 1 ? "1 change is" : `${nPending} changes are`} not saved yet. Retrying automatically.
          </span>
          <button type="button" className="rounded-md bg-white/20 px-3 py-1 font-semibold" onClick={() => getDataStore().retryPending()}>
            Retry now
          </button>
        </div>
      )}
      {nPending === 0 && data.sWriteError && (
        <div role="alert" className={`${S_BANNER} bg-surface-2`}>
          <span className="flex-1">{data.sWriteError}</span>
          <button type="button" className="rounded-md px-2 py-1 text-muted" onClick={() => getDataStore().dismissWriteError()}>
            Dismiss
          </button>
        </div>
      )}
      {nQuarantine > 0 && (
        <div role="status" className={`${S_BANNER} bg-surface-2`}>
          <span className="flex-1">
            {nQuarantine} stored {nQuarantine === 1 ? "record could" : "records could"} not be read and {nQuarantine === 1 ? "is" : "are"} skipped.
            Details: Settings, Error log.
          </span>
          <button type="button" className="rounded-md px-2 py-1 text-muted" onClick={() => setDismissedQuarantine(data.quarantine.length)}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
