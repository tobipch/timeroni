"use client";
import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  sTitle: string;
  bOpen: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** Native <dialog> as modal: focus trap, Escape and backdrop handling come from the browser. */
export function Modal({ sTitle, bOpen, onClose, children }: Props) {
  const elDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = elDialog.current;
    if (!el) return;
    if (bOpen && !el.open) el.showModal();
    if (!bOpen && el.open) el.close();
  }, [bOpen]);

  return (
    <dialog
      ref={elDialog}
      aria-label={sTitle}
      className="m-auto w-[min(92vw,28rem)] rounded-2xl bg-surface p-0 text-fg"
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
        <h2 className="mb-4 text-lg font-semibold">{sTitle}</h2>
        {children}
      </div>
    </dialog>
  );
}
