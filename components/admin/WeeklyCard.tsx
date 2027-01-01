"use client";
import { useCallback, useEffect, useState } from "react";
import { getEvent } from "@/lib/scramble/events";
import { weeklyAdminSchema, type WeeklyAdminAction, type WeeklyAdminList } from "@/lib/weekly/protocol";
import { isoWeekNumber } from "@/lib/weekly/rules";
import { Fold, Panel } from "./parts";

type Item = WeeklyAdminList["aItems"][number];
const isWaiting = (item: Item) => item.status === "review";

function Result({ item, onDecide }: { item: Item; onDecide: (action: WeeklyAdminAction["action"]) => void }) {
  return (
    <li className="py-3">
      <p className="flex justify-between gap-3 font-semibold">
        <span className="min-w-0 truncate">
          {item.sName}, {getEvent(item.event).name}
        </span>
        <span className="font-mono">{item.sValue}</span>
      </p>
      <p className="font-mono text-sm">{item.aAttempts.join("  ")}</p>
      <p className="text-[13px] text-muted">
        Week {isoWeekNumber(item.nWeek)}, official {item.sOfficial ?? "none"}, usual in Timeroni {item.sUsual ?? "unknown"}
      </p>
      <div className="flex gap-5 text-sm font-semibold">
        <button type="button" className="py-1 text-accent-text" onClick={() => onDecide("approve")}>
          {item.status === "removed" ? "Put back" : "Approve"}
        </button>
        {item.status === "review" && (
          <button type="button" className="py-1 text-muted" onClick={() => onDecide("remove")}>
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
  );
}

/** Weekly Competition: results that look unrealistic wait here; removed ones can be put back. */
export function WeeklyCard({ onCount }: { onCount: (nWaiting: number) => void }) {
  const [list, setList] = useState<WeeklyAdminList | null>(null);
  const [sError, setError] = useState<string | null>(null);

  const request = useCallback(async (body?: WeeklyAdminAction) => {
    try {
      const response = await fetch("/api/admin/weekly", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
      if (!response.ok) return setError(`The results could not be loaded or changed (error ${response.status}).`);
      const next = weeklyAdminSchema.parse(await response.json());
      setList(next);
      onCount(next.aItems.filter(isWaiting).length);
      setError(null);
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error));
    }
  }, [onCount]);
  useEffect(() => {
    // Loading on mount is the point of the card; the fetch sets state only after it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void request();
  }, [request]);

  const aWaiting = list?.aItems.filter(isWaiting) ?? [];
  const aRemoved = list?.aItems.filter((item) => !isWaiting(item)) ?? [];
  const results = (aItems: readonly Item[]) => (
    <ul className="divide-y divide-surface-2">
      {aItems.map((item) => (
        <Result key={`${item.nWeek}:${item.event}:${item.sUserId}`} item={item} onDecide={(action) => void request({ nWeek: item.nWeek, event: item.event, sUserId: item.sUserId, action })} />
      ))}
    </ul>
  );
  return (
    <Panel sTitle="Weekly Competition" sTestId="admin-weekly">
      {sError && (
        <p role="alert" className="mb-2 text-sm text-holding">
          {sError}
        </p>
      )}
      {!list && !sError && <p className="text-sm text-muted">Loading...</p>}
      {list && aWaiting.length === 0 && <p className="pb-2 text-sm text-muted">Nothing to check. Unusually fast results wait here.</p>}
      {aWaiting.length > 0 && results(aWaiting)}
      {aRemoved.length > 0 && <Fold sTitle={`Removed results (${aRemoved.length})`}>{results(aRemoved)}</Fold>}
    </Panel>
  );
}
