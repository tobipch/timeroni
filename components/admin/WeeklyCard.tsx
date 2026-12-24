"use client";
import { useCallback, useEffect, useState } from "react";
import { getEvent } from "@/lib/scramble/events";
import { weeklyAdminSchema, type WeeklyAdminAction, type WeeklyAdminList } from "@/lib/weekly/protocol";
import { isoWeekNumber } from "@/lib/weekly/rules";

/** Weekly Competition: results that look unrealistic wait here; removed ones can be put back. */
export function WeeklyCard() {
  const [list, setList] = useState<WeeklyAdminList | null>(null);
  const [sError, setError] = useState<string | null>(null);

  const request = useCallback(async (body?: WeeklyAdminAction) => {
    try {
      const response = await fetch("/api/admin/weekly", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
      if (!response.ok) return setError(`The results could not be loaded or changed (error ${response.status}).`);
      setList(weeklyAdminSchema.parse(await response.json()));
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

  const nWaiting = list?.aItems.filter((item) => item.status === "review").length ?? 0;
  return (
    <section className="rounded-2xl bg-surface p-4" aria-label="Weekly Competition" data-testid="admin-weekly">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">Weekly Competition</h2>
        {nWaiting > 0 && <p className="text-sm text-muted">{nWaiting} to check</p>}
      </div>
      {sError && (
        <p role="alert" className="mt-2 text-sm text-holding">
          {sError}
        </p>
      )}
      {!list && !sError && <p className="mt-2 text-sm text-muted">Loading...</p>}
      {list?.aItems.length === 0 && <p className="mt-2 text-sm text-muted">Nothing to check. Unusually fast results wait here.</p>}
      {list && list.aItems.length > 0 && (
        <ul className="mt-1 max-h-[32rem] divide-y divide-surface-2 overflow-y-auto">
          {list.aItems.map((item) => (
            <li key={`${item.nWeek}:${item.event}:${item.sUserId}`} className="py-3">
              <p className="flex justify-between gap-3 font-semibold">
                <span className="min-w-0 truncate">
                  {item.sName}, {getEvent(item.event).name}
                </span>
                <span className="font-mono">{item.sValue}</span>
              </p>
              <p className="font-mono text-sm">{item.aAttempts.join("  ")}</p>
              <p className="text-[13px] text-muted">
                Week {isoWeekNumber(item.nWeek)}, official {item.sOfficial ?? "none"}, usual in Timeroni {item.sUsual ?? "unknown"}
                {item.status === "removed" ? ", removed" : ""}
              </p>
              <div className="flex gap-5 text-sm font-semibold">
                <button type="button" className="py-1 text-accent-text" onClick={() => void request({ nWeek: item.nWeek, event: item.event, sUserId: item.sUserId, action: "approve" })}>
                  {item.status === "removed" ? "Put back" : "Approve"}
                </button>
                {item.status === "review" && (
                  <button type="button" className="py-1 text-muted" onClick={() => void request({ nWeek: item.nWeek, event: item.event, sUserId: item.sUserId, action: "remove" })}>
                    Remove
                  </button>
                )}
                {item.sWcaId && (
                  <a href={`https://www.worldcubeassociation.org/persons/${item.sWcaId}`} target="_blank" rel="noreferrer" className="py-1 text-accent-text">
                    WCA profile
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
