"use client";
import { useCallback, useMemo, useState } from "react";
import { Modal } from "@/components/Modal";
import { SessionPill } from "@/components/session/SessionPill";
import { UndoToast } from "@/components/timer/UndoToast";
import { VirtualList } from "@/components/VirtualList";
import { getDataStore, useData } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import { DNF } from "@/lib/stats/average";
import { buildRounds, type Round } from "@/lib/stats/compsim";
import { usePrecision } from "@/lib/settings/settings";
import { formatAverageMs, formatMs, formatResult, type Precision } from "@/lib/timer/time";
import { SolveDetail } from "./SolveDetail";

type View = "solves" | "rounds" | "trash";

const N_ROW_HEIGHT = 56;
const S_CHIP = "rounded-lg bg-surface-2 px-3 py-2 text-sm aria-pressed:bg-accent aria-pressed:text-white";

/** Value shown for a solve: the total result, or one phase split (multiphase filter). */
function displayValue(solve: Solve, nPhase: number, nDp: Precision): string {
  if (nPhase === 0) return formatResult(solve.timeMs, solve.penalty, nDp);
  const aPhases = solve.phasesMs;
  const nEnd = aPhases?.[nPhase - 1];
  if (nEnd === undefined) return "-";
  return formatMs(nEnd - (aPhases?.[nPhase - 2] ?? 0), nDp);
}

function formatRoundResult(round: Round, nDp: Precision): string {
  if (round.nResultMs === null) return round.bCurrent ? `${round.solves.length}/${round.nSize} in progress` : "incomplete";
  const sValue = round.nResultMs === DNF ? "DNF" : formatAverageMs(round.nResultMs, nDp);
  const sLabel = round.format === "bo3" ? "Best" : round.format === "ao5" ? "Ao5" : "Mo3";
  return `${sLabel} ${sValue}`;
}

export function TimesScreen() {
  const data = useData();
  const nDp = usePrecision();
  const session = data.activeSession;
  const [view, setView] = useState<View>("solves");
  const [sQuery, setQuery] = useState("");
  const [nPhase, setPhase] = useState(0);
  const [bSelecting, setSelecting] = useState(false);
  const [mSelected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [sDetailId, setDetailId] = useState<string | null>(null);
  const [aUndoIds, setUndoIds] = useState<readonly string[] | null>(null);
  const [bConfirmEmpty, setConfirmEmpty] = useState(false);
  const [sMoveTarget, setMoveTarget] = useState("");

  const sNeedle = sQuery.trim().toLowerCase();
  const aSolves = useMemo(() => {
    const aSource = view === "trash" ? data.deletedSolves : data.solves;
    if (!sNeedle) return aSource;
    return aSource.filter((s) => s.comment?.toLowerCase().includes(sNeedle));
  }, [data.solves, data.deletedSolves, view, sNeedle]);
  const aRounds = useMemo(() => (session?.type === "compsim" ? buildRounds(data.solves) : []), [session?.type, data.solves]);
  const nTotal = data.solves.length;
  const detail = sDetailId ? (data.solves.find((s) => s.id === sDetailId) ?? null) : null;
  const dismissUndo = useCallback(() => setUndoIds(null), []);

  const toggleSelected = (sId: string) => {
    setSelected((mPrev) => {
      const mNext = new Set(mPrev);
      if (mNext.has(sId)) mNext.delete(sId);
      else mNext.add(sId);
      return mNext;
    });
  };
  const endSelection = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const deleteSelected = async () => {
    const aIds = [...mSelected];
    if (await getDataStore().deleteSolves(aIds)) {
      setUndoIds(aIds);
      endSelection();
    }
  };
  const moveSelected = async () => {
    if (!sMoveTarget) return;
    if (await getDataStore().moveSolves([...mSelected], sMoveTarget)) endSelection();
  };

  const renderSolve = (nIndex: number) => {
    const solve = aSolves[nIndex];
    if (!solve) return null;
    const nNumber = view === "solves" && !sNeedle ? nTotal - nIndex : null;
    const bSelected = mSelected.has(solve.id);
    if (view === "trash") {
      return (
        <div className="flex h-full w-full items-center gap-3 border-b border-surface-2 px-4">
          <span className="flex-1 font-mono text-lg tabular-nums">{displayValue(solve, nPhase, nDp)}</span>
          {solve.comment && <span className="max-w-[35%] truncate text-xs text-muted">{solve.comment}</span>}
          <button type="button" className="rounded-md bg-surface-2 px-3 py-1 text-sm" onClick={() => void getDataStore().restoreSolves([solve.id])}>
            Restore
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        className="flex h-full w-full items-center gap-3 border-b border-surface-2 px-4 text-left"
        aria-pressed={bSelecting ? bSelected : undefined}
        onClick={() => {
          if (bSelecting) toggleSelected(solve.id);
          else setDetailId(solve.id);
        }}
      >
        {bSelecting && (
          <span aria-hidden="true" className={`h-5 w-5 rounded border ${bSelected ? "border-accent bg-accent" : "border-muted"}`} />
        )}
        <span className="w-14 text-sm text-muted tabular-nums">{nNumber ?? ""}</span>
        <span className="flex-1 font-mono text-lg tabular-nums">{displayValue(solve, nPhase, nDp)}</span>
        {solve.comment && <span className="max-w-[35%] truncate text-xs text-muted">{solve.comment}</span>}
      </button>
    );
  };

  const renderRound = (nIndex: number) => {
    const round = aRounds[nIndex];
    if (!round) return null;
    return (
      <div className="flex h-full items-center gap-3 border-b border-surface-2 px-4">
        <span className="w-20 text-sm text-muted">Round {round.nNumber}</span>
        <span className="w-40 font-mono">{formatRoundResult(round, nDp)}</span>
        <span className="flex flex-1 gap-2 overflow-x-auto font-mono text-sm text-muted">
          {round.solves.map((s) => (
            <button key={s.id} type="button" className="underline-offset-2 hover:underline" onClick={() => setDetailId(s.id)}>
              {formatResult(s.timeMs, s.penalty, nDp)}
            </button>
          ))}
        </span>
      </div>
    );
  };

  return (
    <main className="page-pad flex h-dvh flex-col">
      <div className="flex flex-col gap-3 border-b border-surface-2 p-4 pt-[calc(env(safe-area-inset-top)+12px)]">
        <div className="flex items-center justify-between gap-2">
          <SessionPill />
          <span className="text-sm text-muted" data-testid="times-count">
            {nTotal} {nTotal === 1 ? "solve" : "solves"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={S_CHIP} aria-pressed={view === "solves"} onClick={() => setView("solves")}>
            Solves
          </button>
          {session?.type === "compsim" && (
            <button type="button" className={S_CHIP} aria-pressed={view === "rounds"} onClick={() => { setView("rounds"); endSelection(); }}>
              Rounds
            </button>
          )}
          <button type="button" className={S_CHIP} aria-pressed={view === "trash"} onClick={() => { setView("trash"); endSelection(); }}>
            Trash ({data.deletedSolves.length})
          </button>
          {view === "solves" && (
            <button type="button" className={S_CHIP} aria-pressed={bSelecting} onClick={() => (bSelecting ? endSelection() : setSelecting(true))}>
              Select
            </button>
          )}
        </div>
        {view !== "rounds" && (
          <div className="flex gap-2">
            <input
              type="search"
              aria-label="Search comments"
              placeholder="Search comments"
              className="min-w-0 flex-1 rounded-lg bg-surface-2 px-3 py-2"
              value={sQuery}
              onChange={(e) => setQuery(e.target.value)}
            />
            {session?.type === "multiphase" && (
              <select
                aria-label="Phase"
                className="rounded-lg bg-surface-2 px-3 py-2"
                value={nPhase}
                onChange={(e) => setPhase(Number(e.target.value))}
              >
                <option value={0}>Total</option>
                {Array.from({ length: session.nPhases ?? 2 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Phase {i + 1}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {view === "rounds" ? (
        <VirtualList sLabel="Rounds" nCount={aRounds.length} nRowHeight={N_ROW_HEIGHT} getKey={(i) => aRounds[i]?.roundId ?? String(i)} renderRow={renderRound} />
      ) : aSolves.length === 0 ? (
        <p className="p-6 text-center text-muted">{view === "trash" ? "Trash is empty." : sNeedle ? "No matching solves." : "No solves yet."}</p>
      ) : (
        <VirtualList sLabel="Solves" nCount={aSolves.length} nRowHeight={N_ROW_HEIGHT} getKey={(i) => aSolves[i]?.id ?? String(i)} renderRow={renderSolve} />
      )}

      {view === "trash" && (data.deletedSolves.length > 0 || data.deletedSessions.length > 0) && (
        <div className="flex flex-col gap-2 border-t border-surface-2 p-4">
          {data.deletedSessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between text-sm">
              <span>Deleted session: {s.name}</span>
              <button type="button" className="rounded-md bg-surface-2 px-3 py-1" onClick={() => void getDataStore().restoreSession(s.id)}>
                Restore
              </button>
            </div>
          ))}
          <button type="button" className="rounded-lg bg-holding px-4 py-2 font-semibold text-white" onClick={() => setConfirmEmpty(true)}>
            Empty trash
          </button>
        </div>
      )}

      {bSelecting && (
        <div className="flex flex-wrap items-center gap-2 border-t border-surface-2 p-4" data-testid="selection-bar">
          <span className="text-sm text-muted">{mSelected.size} selected</span>
          <span className="flex-1" />
          <button type="button" disabled={mSelected.size === 0} className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-holding disabled:opacity-40" onClick={() => void deleteSelected()}>
            Delete
          </button>
          <select aria-label="Move to session" className="rounded-lg bg-surface-2 px-3 py-2 text-sm" value={sMoveTarget} onChange={(e) => setMoveTarget(e.target.value)}>
            <option value="">Move to...</option>
            {data.sessions
              .filter((s) => s.id !== session?.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
          <button type="button" disabled={mSelected.size === 0 || !sMoveTarget} className="rounded-lg bg-surface-2 px-3 py-2 text-sm disabled:opacity-40" onClick={() => void moveSelected()}>
            Move
          </button>
        </div>
      )}

      <SolveDetail solve={detail} onClose={() => setDetailId(null)} onDeleted={(sId) => setUndoIds([sId])} />

      <Modal sTitle="Empty trash?" bOpen={bConfirmEmpty} onClose={() => setConfirmEmpty(false)}>
        <p className="mb-4 text-sm text-muted">
          Deleted solves and sessions are removed permanently from this device. This cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-lg px-4 py-2" onClick={() => setConfirmEmpty(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded-lg bg-holding px-4 py-2 font-semibold text-white"
            onClick={() => void getDataStore().emptyTrash().then(() => setConfirmEmpty(false))}
          >
            Empty trash
          </button>
        </div>
      </Modal>

      {aUndoIds && (
        <UndoToast
          key={aUndoIds.join(",")}
          sMessage={aUndoIds.length === 1 ? "Solve deleted." : `${aUndoIds.length} solves deleted.`}
          onUndo={() => {
            void getDataStore().restoreSolves(aUndoIds);
            setUndoIds(null);
          }}
          onDismiss={dismissUndo}
        />
      )}
    </main>
  );
}
