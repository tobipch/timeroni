"use client";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { sendFeedback } from "@/lib/feedback/client";
import { N_FEEDBACK_MAX } from "@/lib/feedback/protocol";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";

/** Unsent text survives closing the sheet, a page change and the banner going away (until a reload). */
let sDraft = "";

/** Text field and Send; the banner's version is one line that grows with the text. */
export function FeedbackForm({ bCompact = false, onSent }: { bCompact?: boolean; onSent: () => void }) {
  const [sText, setText] = useState(sDraft);
  const [bSending, setSending] = useState(false);
  const [sError, setError] = useState<string | null>(null);
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const bSignedIn = account.status === "ready" && account.user !== null;

  const change = (sNext: string) => {
    sDraft = sNext;
    setText(sNext);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (bSending || !sText.trim()) return;
    setSending(true);
    setError(null);
    const sProblem = await sendFeedback(sText, bSignedIn);
    setSending(false);
    if (sProblem) return setError(sProblem);
    change("");
    onSent();
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className={bCompact ? "flex items-end gap-2" : "flex flex-col gap-3"}>
        <textarea
          aria-label="Your feedback"
          rows={bCompact ? 1 : 5}
          maxLength={N_FEEDBACK_MAX}
          placeholder={bCompact ? "Your idea" : undefined}
          className={`resize-none rounded-xl bg-surface-2 px-3.5 text-base select-text ${bCompact ? "field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 py-2.5" : "w-full py-3"}`}
          value={sText}
          onChange={(e) => change(e.target.value)}
        />
        <button type="submit" disabled={bSending || !sText.trim()} className="h-11 shrink-0 rounded-[10px] bg-accent px-[18px] font-semibold text-white disabled:opacity-40">
          {bSending ? "Sending..." : "Send"}
        </button>
      </div>
      {sError && (
        <p role="alert" className="mt-2 text-sm text-holding">
          {sError}
        </p>
      )}
      {(bSignedIn || !bCompact) && (
        <p className={`text-[13px] text-muted ${bCompact ? "mt-2" : "mt-3"}`}>
          {bSignedIn ? "Sent with your WCA name and ID, so we can get back to you." : "Sent without your name. We only see your type of device."}
        </p>
      )}
    </form>
  );
}
