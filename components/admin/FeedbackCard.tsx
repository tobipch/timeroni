"use client";
import { useCallback, useEffect, useState } from "react";
import { feedbackListSchema, type FeedbackAction, type FeedbackItem, type FeedbackList } from "@/lib/feedback/protocol";

const df = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Feedback of all users, newest first: mark as done or delete. */
export function FeedbackCard() {
  const [list, setList] = useState<FeedbackList | null>(null);
  const [sError, setError] = useState<string | null>(null);

  const request = useCallback(async (body?: { id: number; action: FeedbackAction }) => {
    try {
      const response = await fetch("/api/admin/feedback", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
      if (!response.ok) return setError(`The feedback could not be loaded or changed (error ${response.status}).`);
      setList(feedbackListSchema.parse(await response.json()));
      setError(null);
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error));
    }
  }, []);
  useEffect(() => {
    // Loading on mount is the point of the card; the fetch sets state only after it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void request();
  }, [request]);

  const remove = (item: FeedbackItem) => {
    if (window.confirm(`Delete this feedback for good?\n\n${item.text.slice(0, 200)}`)) void request({ id: item.id, action: "delete" });
  };

  return (
    <section className="rounded-2xl bg-surface p-4" aria-label="Feedback" data-testid="admin-feedback">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">Feedback</h2>
        {list && list.nTotal > 0 && (
          <p className="text-sm text-muted">
            {list.nOpen} open, {list.nTotal} in total
          </p>
        )}
      </div>
      {sError && (
        <p role="alert" className="mt-2 text-sm text-holding">
          {sError}
        </p>
      )}
      {!list && !sError && <p className="mt-2 text-sm text-muted">Loading...</p>}
      {list?.nTotal === 0 && <p className="mt-2 text-sm text-muted">No feedback yet.</p>}
      {list && list.aItems.length > 0 && (
        <ul className="mt-1 max-h-[32rem] divide-y divide-surface-2 overflow-y-auto">
          {list.aItems.map((item) => (
            <li key={item.id} className="py-3">
              <p className="text-[13px] text-muted">
                {df.format(item.at)}, {item.device}
                {item.bInstalled ? ", installed" : ""}
              </p>
              <p className={`my-1 break-words whitespace-pre-wrap select-text ${item.bDone ? "text-muted" : "font-semibold"}`}>{item.text}</p>
              <div className="flex gap-5 text-sm font-semibold">
                <button type="button" className="py-1 text-accent-text" onClick={() => void request({ id: item.id, action: item.bDone ? "reopen" : "done" })}>
                  {item.bDone ? "Reopen" : "Mark as done"}
                </button>
                <button type="button" className="py-1 text-muted" onClick={() => remove(item)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
