"use client";
import { useEffect } from "react";

interface Props {
  sMessage: string;
  onUndo: () => void;
  onDismiss: () => void;
  nDurationMs?: number;
}

export function UndoToast({ sMessage, onUndo, onDismiss, nDurationMs = 5000 }: Props) {
  useEffect(() => {
    const nTimeout = window.setTimeout(onDismiss, nDurationMs);
    return () => window.clearTimeout(nTimeout);
  }, [onDismiss, nDurationMs]);

  return (
    <div
      role="status"
      className="rise-in fixed bottom-[calc(env(safe-area-inset-bottom)+72px)] md:bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-xl bg-surface-2 px-4 py-3 text-sm shadow-lg"
    >
      <span>{sMessage}</span>
      <button type="button" className="font-semibold text-accent-text" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
