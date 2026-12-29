"use client";
import { useCallback, useEffect, useState } from "react";
import { feedbackListSchema, type FeedbackList } from "@/lib/feedback/protocol";

const df = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Feedback of all users as an inbox, newest first: archiving is the only action, the archive opens in place. */
export function FeedbackCard() {
  const [list, setList] = useState<FeedbackList | null>(null);
  const [bArchive, setArchive] = useState(false);
  const [bBusy, setBusy] = useState(true);
  const [sError, setError] = useState<string | null>(null);

  const request = useCallback(async (bShowArchive: boolean, nArchiveId?: number) => {
    setBusy(true);
    try {
      const response =
        nArchiveId === undefined
          ? await fetch(`/api/admin/feedback${bShowArchive ? "?archive=1" : ""}`, { cache: "no-store" })
          : await fetch("/api/admin/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: nArchiveId }) });
      if (!response.ok) return setError(`The feedback could not be loaded or archived (error ${response.status}).`);
      setList(feedbackListSchema.parse(await response.json()));
      setArchive(bShowArchive);
      setError(null);
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    // Loading on mount is the point of the card.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void request(false);
  }, [request]);

  return (
    <section className="rounded-2xl bg-surface p-4" aria-label="Feedback" data-testid="admin-feedback">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">{bArchive ? "Feedback archive" : "Feedback"}</h2>
        <button type="button" disabled={bBusy} className="rounded-lg bg-surface-2 px-3 py-1.5 text-sm font-semibold text-accent-text" onClick={() => void request(!bArchive)}>
          {bArchive ? "Back" : `Archive (${list?.nArchived ?? 0})`}
        </button>
      </div>
      {sError && (
        <p role="alert" className="mt-2 text-sm text-holding">
          {sError}
        </p>
      )}
      {!list && !sError && <p className="mt-2 text-sm text-muted">Loading...</p>}
      {list?.aItems.length === 0 && <p className="mt-1 text-sm text-muted">{bArchive ? "The archive is empty." : "No new feedback."}</p>}
      {list && list.aItems.length > 0 && (
        <ul className="mt-1 max-h-[32rem] divide-y divide-surface-2 overflow-y-auto">
          {list.aItems.map((item) => (
            <li key={item.id} className="py-3">
              <p className="text-[13px] text-muted">
                {df.format(item.at)}, {item.device}
                {item.bInstalled ? ", installed" : ""}
              </p>
              {item.sName && (
                <p className="text-[13px] font-semibold">
                  {item.sName}
                  {item.sWcaId && (
                    <>
                      {", "}
                      <a href={`https://www.worldcubeassociation.org/persons/${item.sWcaId}`} target="_blank" rel="noreferrer" className="text-accent-text">
                        {item.sWcaId}
                      </a>
                    </>
                  )}
                </p>
              )}
              <p className="my-1 break-words whitespace-pre-wrap select-text">{item.text}</p>
              {!bArchive && (
                <button type="button" disabled={bBusy} className="py-1 text-sm font-semibold text-accent-text" onClick={() => void request(false, item.id)}>
                  Archive
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
