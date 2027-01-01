"use client";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "@/components/Icons";

interface Props {
  sTitle: string;
  bOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  /** A sheet at the bottom edge with bigger controls (the rooms tools) instead of a centred box. */
  bSheet?: boolean;
  /** The whole screen on phones, a large box on big screens; the children get the rest of its height. */
  bFull?: boolean;
  /** Quiet text after the title. */
  sSubtitle?: string;
  /** A button next to the close button. */
  action?: ReactNode;
  /** Language of the content where it is not the app's (Manchester Prestige). */
  sLang?: string;
}

const subscribeNever = () => () => undefined;

/**
 * Native <dialog> as modal: focus trap, Escape and backdrop handling come from the browser. It is
 * portalled to <body>: inside the timer surface (stats card, scramble) the surface's pointer handling
 * and touch-action: none would otherwise swallow taps and scrolling in the dialog.
 */
export function Modal({ sTitle, bOpen, onClose, children, bSheet = false, bFull = false, sSubtitle, action, sLang }: Props) {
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
      lang={sLang}
      className={`p-0 text-fg outline-none ${bFull ? "dialog-full bg-bg" : `bg-surface ${bSheet ? "mx-auto mt-auto mb-0 max-h-[94dvh] w-full max-w-xl rounded-t-3xl" : "m-auto w-[min(92vw,28rem)] rounded-2xl"}`}`}
      onClose={() => {
        // close() queues the event; if the dialog was reopened meanwhile (e.g. Cancel, then an
        // immediate swipe), this stale event must not close it again.
        if (!elDialog.current?.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={bFull ? "dialog-full-body" : bSheet ? "px-4 pt-3.5 pb-[max(20px,env(safe-area-inset-bottom))]" : "p-5"}>
        <div className={bSheet || bFull ? "mb-3 flex items-center justify-between gap-3" : "mb-4 flex items-start justify-between gap-3"}>
          <h2 className={bSheet || bFull ? `text-[22px] font-extrabold ${bFull ? "min-w-0 truncate" : ""}` : "text-lg font-semibold"}>
            {sTitle}
            {sSubtitle && <span className="ml-2.5 text-[15px] font-normal text-muted">{sSubtitle}</span>}
          </h2>
          {action && <span className="ml-auto">{action}</span>}
          <button
            type="button"
            aria-label="Close"
            className={`flex shrink-0 items-center justify-center rounded-full text-muted ${bFull ? "bg-surface" : "bg-surface-2"} ${bSheet || bFull ? "h-11 w-11" : "-mt-1 -mr-1 h-8 w-8"}`}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}
