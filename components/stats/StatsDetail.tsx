"use client";
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { formatStat, precisionFor } from "@/lib/stats/format";
import type { Solve } from "@/lib/db/schema";
import { effectiveMs } from "@/lib/stats/average";
import { windowEntries } from "@/lib/stats/charts";
import { averageShareText } from "@/lib/stats/shareText";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { usePrecision } from "@/lib/settings/settings";
import { formatResult } from "@/lib/timer/time";

/** An average to show: its name ("AO5"), value and window (end index in the oldest-first solves). */
export interface AverageRef {
  sName: string;
  nValueMs: number;
  nEnd: number;
  nSize: number;
  bMean: boolean;
  /** A comp sim round: these solves (oldest first) instead of the window ending at nEnd. */
  aSolveIds?: readonly string[];
}

interface Props {
  average: AverageRef | null;
  /** The session's solves, oldest first (the indices of `average` refer to it). */
  aSolvesOldestFirst: readonly Solve[];
  event: EventId;
  onClose: () => void;
  onSelectSolve: (sId: string) => void;
}

function formatDate(nMs: number): string {
  return new Date(nMs).toLocaleDateString(undefined, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** CubeTime's "Stats Detail" sheet: the average, Copy / Share Average and its times (newest first). */
export function StatsDetail({ average, aSolvesOldestFirst, event, onClose, onSelectSolve }: Props) {
  const nDp = precisionFor(event, usePrecision());
  const [sStatus, setStatus] = useState<string | null>(null);
  const aSource = average?.aSolveIds
    ? average.aSolveIds.map((sId) => aSolvesOldestFirst.find((s) => s.id === sId)).filter((s): s is Solve => s !== undefined)
    : aSolvesOldestFirst;
  const nEnd = average?.aSolveIds ? aSource.length - 1 : (average?.nEnd ?? -1);
  const aEntries = average
    ? windowEntries(aSource.map(effectiveMs), nEnd, average.aSolveIds ? aSource.length : average.nSize, average.bMean)
        .map((entry) => ({ ...entry, solve: aSource[entry.nIndex] }))
        .filter((entry): entry is { nIndex: number; bTrimmed: boolean; solve: Solve } => entry.solve !== undefined)
        .reverse()
    : [];
  const sAverage = average ? formatStat(average.nValueMs, nDp) : "-";
  const sText = () =>
    averageShareText(
      average?.sName ?? "",
      average ? sAverage : null,
      aEntries.map((e) => ({ sTime: formatResult(e.solve.timeMs, e.solve.penalty, nDp), bTrimmed: e.bTrimmed, sScramble: e.solve.scramble })),
    );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sText());
      setStatus("Copied.");
    } catch (error: unknown) {
      setStatus(`Copy failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text: sText() });
    } catch (error: unknown) {
      // Closing the share sheet rejects with AbortError: nothing to report.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStatus(`Share failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };
  const bCanShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <Modal
      sTitle="Stats Detail"
      bOpen={average !== null}
      onClose={() => {
        setStatus(null);
        onClose();
      }}
    >
      <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto overscroll-contain *:shrink-0" data-testid="stats-detail">
        <div className="rounded-lg bg-surface-2 p-3">
          <p className="font-mono text-[34px] leading-tight font-bold tabular-nums" data-testid="stats-detail-average">
            {sAverage}
          </p>
          <hr className="my-2 border-muted/30" />
          <p className="text-sm font-medium">
            <PuzzleIcon event={event} nSize={16} sClassName="mr-1 align-[-2px]" />
            {getEvent(event).name} <span className="text-muted">|</span> {average?.sName.toLowerCase()}
          </p>
        </div>
        <p className="-mt-2 self-end font-mono text-[13px] text-muted/40">Timeroni</p>
        <div className="flex gap-2">
          <button type="button" className="flex-1 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent-text" onClick={() => void copy()}>
            Copy Average
          </button>
          {bCanShare && (
            <button type="button" className="flex-1 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent-text" onClick={() => void share()}>
              Share Average
            </button>
          )}
        </div>
        {sStatus && (
          <p role="status" className="text-sm text-muted">
            {sStatus}
          </p>
        )}
        <div className="rounded-lg bg-surface-2 p-3">
          <h3 className="text-sm font-semibold">TIMES</h3>
          <hr className="my-2 border-muted/30" />
          <ol className="flex flex-col divide-y divide-muted/20" data-testid="stats-detail-times">
            {aEntries.map((entry, i) => (
              <li key={entry.solve.id}>
                <button type="button" className="flex w-full flex-col py-2 text-left" onClick={() => onSelectSolve(entry.solve.id)}>
                  <span className="flex items-baseline gap-2">
                    <span className="text-[15px] font-semibold text-accent-text">{i + 1}.</span>
                    <span className={`font-mono text-[20px] font-bold tabular-nums ${entry.bTrimmed ? "text-muted" : ""}`}>
                      {entry.bTrimmed ? `(${formatResult(entry.solve.timeMs, entry.solve.penalty, nDp)})` : formatResult(entry.solve.timeMs, entry.solve.penalty, nDp)}
                    </span>
                    <span className="ml-auto text-sm text-muted">{formatDate(entry.solve.createdAt)}</span>
                  </span>
                  <span className="font-mono text-[13px] break-words">{entry.solve.scramble || "..."}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <button type="button" className="self-end rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
