"use client";
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { FeedbackForm } from "./FeedbackForm";

/** Settings > Send Feedback. */
export function FeedbackSheet({ bOpen, onClose }: { bOpen: boolean; onClose: () => void }) {
  const [bSent, setSent] = useState(false);
  const close = () => {
    setSent(false);
    onClose();
  };
  return (
    <Modal sTitle={bSent ? "Thank you!" : "What would you improve?"} bOpen={bOpen} onClose={close} bSheet>
      {bSent ? (
        <>
          <p role="status" className="mb-4 text-muted">
            We read every message.
          </p>
          <button type="button" className="h-11 w-full rounded-[10px] bg-surface-2 font-semibold" onClick={close}>
            Close
          </button>
        </>
      ) : (
        <>
          <p className="mb-3 text-muted">What is missing, what annoys you, what could be better?</p>
          {bOpen && <FeedbackForm onSent={() => setSent(true)} />}
          <p className="mt-3 text-[13px] text-muted">Sent without your name. We only see your type of device.</p>
        </>
      )}
    </Modal>
  );
}
