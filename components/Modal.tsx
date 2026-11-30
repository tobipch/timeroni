"use client";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "@/components/Icons";

interface Props {
  sTitle: string;
  bOpen: boolean;
  onClose: () => void;
  children: ReactNode;
}

const subscribeNever = () => () => undefined;

/**
 * Native <dialog> as modal: focus trap, Escape and backdrop handling come from the browser. It is
 * portalled to <body>: inside the timer surface (stats card, scramble) the surface's pointer handling
 * and touch-action: none would otherwise swallow taps and scrolling in the dialog.
 */
export function Modal({ sTitle, bOpen, onClose, children }: Props) {
  const elDialog = useRef<HTMLDialogElement>(null);
  // Client only (the dialog starts closed, so the server renders nothing).
  const bClient = useSyncExternalStore(subscribeNever, () => true, () => false);

  useEffect(() => {
    const el = elDialog.current;
    if (!el) return;
    if (bOpen && !el.open) {
      el.showModal();
      // showModal() focuses the first button (the X), which then shows a focus ring on touch devices.
      // The dialog itself takes the focus instead; Tab still reaches every control.
      el.focus();
    }
    if (!bOpen && el.open) el.close();
  }, [bOpen, bClient]);

  if (!bClient) return null;
  return createPortal(
    <dialog
      ref={elDialog}
      aria-label={sTitle}
      tabIndex={-1}
      className="m-auto w-[min(92vw,28rem)] rounded-2xl bg-surface p-0 text-fg outline-none"
      onClose={() => {
        // close() queues the event; if the dialog was reopened meanwhile (e.g. Cancel, then an
        // immediate swipe), this stale event must not close it again.
        if (!elDialog.current?.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold">{sTitle}</h2>
          <button type="button" aria-label="Close" className="-mt-1 -mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}
