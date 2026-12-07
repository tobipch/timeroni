"use client";
import {
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { CircleCheckIcon, CloseIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { SessionPill } from "@/components/session/SessionPill";
import { StatsDetail, type AverageRef } from "@/components/stats/StatsDetail";
import { UndoToast } from "@/components/timer/UndoToast";
import { useLongPress } from "@/components/useLongPress";
import { VirtualList } from "@/components/VirtualList";
import { getDataStore, useData } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import {
  getServerSettings,
  getSettings,
  subscribeSettings,
} from "@/lib/settings/settings";
import { DNF, effectiveMs } from "@/lib/stats/average";
import { windowEntries } from "@/lib/stats/charts";
import { buildRounds, type Round } from "@/lib/stats/compsim";
import { formatStat, precisionFor, solveText } from "@/lib/stats/format";
import { solvesShareText } from "@/lib/stats/shareText";
import {
  defaultTimeListOptions,
  phaseValue,
  timeList,
  type TimeListOptions,
} from "@/lib/stats/timeList";
import {
  formatMs,
  type Penalty,
  type Precision,
} from "@/lib/timer/time";
import { SolveDetail } from "./SolveDetail";
import { sessionData } from "@/lib/stats/sessionCache";

const N_COLUMNS = 3;
const N_CELL = 55;
const N_GAP = 10;
const S_BUBBLE =
  "flex h-[35px] min-w-[35px] shrink-0 items-center justify-center rounded-md bg-surface";
const S_MENU_ITEM = "w-full py-2.5 text-left aria-pressed:font-semibold";
const S_SECTION =
  "mt-2 text-xs font-semibold tracking-wide text-muted uppercase";

/** Shown time of a solve: the result, or one phase of a multiphase solve. */
function cellText(solve: Solve, nPhase: number, nDp: Precision): string {
  if (nPhase === 0) return solveText(solve, nDp);
  const nValue = phaseValue(solve, nPhase);
  return nValue === DNF ? "DNF" : formatMs(nValue, nDp);
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L20 20" />
    </svg>
  );
}

function FilterIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M7 12h10M10 17h4" />
    </svg>
  );
}

function EllipsisIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="6" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="18" cy="12" r="1.8" />
    </svg>
  );
}

/** One grid cell (CubeTime's TimeCard): tap opens the detail (or selects), long press the menu. */
function TimeCell({
  sText,
  bSelecting,
  bSelected,
  onTap,
  onLongPress,
}: {
  sText: string;
  bSelecting: boolean;
  bSelected: boolean;
  onTap: () => void;
  onLongPress: () => void;
}) {
  const handlers = useLongPress(bSelecting ? onTap : onLongPress, onTap);
  return (
    <div role="listitem" className="min-w-0 flex-1">
      <button
        type="button"
        aria-pressed={bSelecting ? bSelected : undefined}
        className={`relative flex w-full items-center justify-center rounded-lg font-mono text-[17px] font-[650] tabular-nums select-none ${
          bSelected ? "bg-indent-0" : "bg-surface"
        }`}
        style={{ height: N_CELL }}
        {...handlers}
      >
        <span className="truncate px-1">{sText}</span>
        {bSelected && (
          <CircleCheckIcon
            className="absolute top-1 right-1 text-accent-text"
            width="16"
            height="16"
          />
        )}
      </button>
    </div>
  );
}

/** Older comp sim round (CubeTime's TimeBar): average and its times, trimmed in parentheses. */
function RoundBar({
  round,
  nDp,
  onOpen,
  onMenu,
}: {
  round: Round;
  nDp: Precision;
  onOpen: () => void;
  onMenu: () => void;
}) {
  const handlers = useLongPress(onMenu, onOpen);
  const aEntries = windowEntries(
    round.solves.map(effectiveMs),
    round.solves.length - 1,
    round.solves.length,
    round.format !== "ao5",
  );
  return (
    <div role="listitem">
      <button
        type="button"
        className="flex w-full flex-col gap-1 rounded-[10px] bg-surface px-3 py-2.5 text-left select-none"
        {...handlers}
      >
        <span className="font-mono text-[22px] font-bold tabular-nums">
          {round.nResultMs === null
            ? "incomplete"
            : formatStat(round.nResultMs, nDp)}
        </span>
        <span className="font-mono text-sm tabular-nums">
          {aEntries.map((entry, i) => {
            const solve = round.solves[entry.nIndex];
            if (!solve) return null;
            const sTime = solveText(solve, nDp);
            return (
              <span
                key={solve.id}
                className={entry.bTrimmed ? "text-muted" : undefined}
              >
                {i > 0 ? ", " : ""}
                {entry.bTrimmed ? `(${sTime})` : sTime}
              </span>
            );
          })}
        </span>
      </button>
    </div>
  );
}

function MenuSection({
  sTitle,
  children,
}: {
  sTitle: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col divide-y divide-surface">
      <h3 className={S_SECTION}>{sTitle}</h3>
      {children}
    </div>
  );
}

export function TimesScreen() {
  const data = useData();
  const settings = useSyncExternalStore(
    subscribeSettings,
    getSettings,
    getServerSettings,
  );
  const session = data.activeSession;
  const nDp = precisionFor(session?.event, settings.nTimesDp);
  const bCompsim = session?.type === "compsim";
  const bMulti = session?.event === "333mbf";
  const [options, setOptions] = useState<TimeListOptions>(
    defaultTimeListOptions,
  );
  const [bSearchOpen, setSearchOpen] = useState(false);
  const [bSortMenu, setSortMenu] = useState(false);
  const [bTrash, setTrash] = useState(false);
  const [bSelecting, setSelecting] = useState(false);
  const [mSelected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bSelectMenu, setSelectMenu] = useState(false);
  const [sMenuSolveId, setMenuSolveId] = useState<string | null>(null);
  const [menuRound, setMenuRound] = useState<Round | null>(null);
  const [confirm, setConfirm] = useState<
    "clear" | "deleteSelected" | "deleteOne" | null
  >(null);
  const [sDetailId, setDetailId] = useState<string | null>(null);
  const [average, setAverage] = useState<AverageRef | null>(null);
  const [aUndoIds, setUndoIds] = useState<readonly string[] | null>(null);
  const [bConfirmEmpty, setConfirmEmpty] = useState(false);
  const [sStatus, setStatus] = useState<string | null>(null);
  const dismissUndo = useCallback(() => setUndoIds(null), []);

  const aSolves = useMemo(
    () =>
      timeList(data.solves, options, (solve) =>
        cellText(solve, options.nPhase, nDp),
      ),
    [data.solves, options, nDp],
  );
  const aRounds = useMemo(
    () => (bCompsim ? buildRounds(data.solves) : []),
    [bCompsim, data.solves],
  );
  const currentRound =
    aRounds[0] && aRounds[0].nResultMs === null && aRounds[0].bCurrent
      ? aRounds[0]
      : null;
  const aOlderRounds = currentRound ? aRounds.slice(1) : aRounds;
  const { aOldestFirst } = useMemo(() => sessionData(data.solves), [data.solves]);
  const aTargets = data.sessions.filter(
    (s) => s.id !== session?.id && s.event === session?.event,
  );
  const menuSolve = sMenuSolveId
    ? (data.solves.find((s) => s.id === sMenuSolveId) ?? null)
    : null;
  const detail = sDetailId
    ? (data.solves.find((s) => s.id === sDetailId) ?? null)
    : null;
  const nTotal = data.solves.length;

  const patch = (change: Partial<TimeListOptions>) =>
    setOptions((prev) => ({ ...prev, ...change }));
  const endSelection = () => {
    setSelecting(false);
    setSelected(new Set());
    setSelectMenu(false);
  };
  const toggleSelected = (sId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(sId)) next.delete(sId);
      else next.add(sId);
      return next;
    });
  const copySolves = async (aIds: readonly string[]) => {
    const aChosen = data.solves.filter((s) => aIds.includes(s.id));
    try {
      await navigator.clipboard.writeText(
        solvesShareText(
          aChosen.map((s) => ({
            sTime: solveText(s, nDp),
            sScramble: s.scramble,
          })),
        ),
      );
      setStatus("Copied.");
    } catch (error: unknown) {
      setStatus(
        `Copy failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  const setPenalties = async (aIds: readonly string[], penalty: Penalty) => {
    for (const sId of aIds) await getDataStore().setPenalty(sId, penalty);
  };
  const deleteIds = async (aIds: readonly string[]) => {
    if (aIds.length > 0 && (await getDataStore().deleteSolves(aIds)))
      setUndoIds(aIds);
  };
  const moveIds = async (aIds: readonly string[], sTarget: string) => {
    await getDataStore().moveSolves(aIds, sTarget);
  };
  const openRound = (round: Round) => {
    if (round.nResultMs === null) return;
    setAverage({
      sName: round.format.toUpperCase(),
      nValueMs: round.nResultMs,
      nEnd: 0,
      nSize: round.solves.length,
      bMean: round.format !== "ao5",
      aSolveIds: round.solves.map((s) => s.id),
    });
  };

  const nRows = Math.ceil(aSolves.length / N_COLUMNS);
  const renderRow = (nRow: number) => (
    <div className="flex gap-2.5 px-4">
      {Array.from({ length: N_COLUMNS }, (_, i) => {
        const solve = aSolves[nRow * N_COLUMNS + i];
        if (!solve) return <span key={i} className="flex-1" />;
        return (
          <TimeCell
            key={solve.id}
            sText={cellText(solve, options.nPhase, nDp)}
            bSelecting={bSelecting}
            bSelected={mSelected.has(solve.id)}
            onTap={() =>
              bSelecting ? toggleSelected(solve.id) : setDetailId(solve.id)
            }
            onLongPress={() => setMenuSolveId(solve.id)}
          />
        );
      })}
    </div>
  );

  const penaltyButtons = (
    current: Penalty | null,
    onPick: (p: Penalty) => void,
  ) =>
    // MultiBLD results decide DNF themselves; FMC has no +2.
    (session?.event === "333fm" ? (["none", "dnf"] as const) : (["none", "plus2", "dnf"] as const)).map((p) => (
      <button
        key={p}
        type="button"
        className={S_MENU_ITEM}
        aria-pressed={current === p}
        onClick={() => onPick(p)}
      >
        <span className="flex items-center justify-between">
          {p === "none" ? "No Penalty" : p === "plus2" ? "+2" : "DNF"}
          {current === p && (
            <CircleCheckIcon className="text-accent-text" width="18" height="18" />
          )}
        </span>
      </button>
    ));
  const moveButtons = (onPick: (sId: string) => void) => (
    <>
      <p className="py-2 text-sm text-muted">
        Only compatible sessions are shown
      </p>
      {aTargets.map((s) => (
        <button
          key={s.id}
          type="button"
          className={S_MENU_ITEM}
          onClick={() => onPick(s.id)}
        >
          {s.name}
        </button>
      ))}
    </>
  );

  return (
    <main className="page-pad flex h-dvh flex-col">
      <div className="flex flex-col gap-3 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-3">
        <div className="flex items-center justify-between gap-2 pt-6">
          <div className="flex items-center gap-2">
            {bSelecting && (
              <button
                type="button"
                aria-label="Selection actions"
                className={S_BUBBLE}
                onClick={() => setSelectMenu(true)}
              >
                <EllipsisIcon />
              </button>
            )}
            <h1 className="text-[34px] font-bold">
              {bTrash ? "Trash" : bSelecting ? "Select Solves" : "Times"}
            </h1>
          </div>
          {bTrash ? (
            <button
              type="button"
              className="font-semibold text-accent-text"
              onClick={() => setTrash(false)}
            >
              Done
            </button>
          ) : (
            !bCompsim &&
            (bSelecting ? (
              <div className="flex gap-3">
                <button
                  type="button"
                  className="font-semibold text-accent-text"
                  onClick={() => setSelected(new Set(aSolves.map((s) => s.id)))}
                >
                  Select All
                </button>
                <button
                  type="button"
                  className="font-semibold text-muted"
                  onClick={endSelection}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="font-semibold text-accent-text"
                onClick={() => setSelecting(true)}
              >
                Select
              </button>
            ))
          )}
        </div>
        {!bTrash && (
          <div className="flex items-center gap-2">
            {!bSearchOpen && <SessionPill />}
            <span className="flex-1" />
            {!bCompsim &&
              (bSearchOpen ? (
                <div className="flex h-[35px] min-w-0 flex-1 items-center gap-2 rounded-md bg-surface px-2">
                  <SearchIcon />
                  <input
                    type="search"
                    aria-label="Search"
                    placeholder="Search..."
                    // Opened by an explicit tap on the search button.
                    autoFocus
                    className="min-w-0 flex-1 bg-transparent"
                    value={options.sQuery}
                    onChange={(e) => patch({ sQuery: e.target.value })}
                  />
                  <button
                    type="button"
                    aria-label="Close search"
                    className="text-muted"
                    onClick={() => {
                      patch({ sQuery: "" });
                      setSearchOpen(false);
                    }}
                  >
                    <CloseIcon />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label="Search"
                  className={S_BUBBLE}
                  onClick={() => setSearchOpen(true)}
                >
                  <SearchIcon />
                </button>
              ))}
            {!bCompsim && (
              <button
                type="button"
                aria-label="Sort and filter"
                className={S_BUBBLE}
                onClick={() => setSortMenu(true)}
              >
                <FilterIcon />
              </button>
            )}
          </div>
        )}
        <p className="sr-only-live" data-testid="times-count">
          {data.bSolvesComplete ? `${nTotal} ${nTotal === 1 ? "solve" : "solves"}` : ""}
        </p>
        {sStatus && (
          <p role="status" className="text-sm text-muted">
            {sStatus}
          </p>
        )}
      </div>

      {/* At start-up a large session may still be loading: no partial list (Clear would miss solves). */}
      {!data.bSolvesComplete ? (
        <p role="status" className="px-4 text-sm text-muted" data-testid="times-loading">
          Loading solves...
        </p>
      ) : bTrash ? (
        <>
          {data.deletedSolves.length === 0 ? (
            <p className="p-6 text-center text-muted">Trash is empty.</p>
          ) : (
            <VirtualList
              sLabel="Solves"
              nCount={data.deletedSolves.length}
              nRowHeight={56}
              getKey={(i) => data.deletedSolves[i]?.id ?? String(i)}
              renderRow={(i) => {
                const solve = data.deletedSolves[i];
                if (!solve) return null;
                return (
                  <div className="flex h-full w-full items-center gap-3 border-b border-surface-2 px-4">
                    <span className="flex-1 font-mono text-lg tabular-nums">
                      {solveText(solve, nDp)}
                    </span>
                    {solve.comment && (
                      <span className="max-w-[35%] truncate text-xs text-muted">
                        {solve.comment}
                      </span>
                    )}
                    <button
                      type="button"
                      className="rounded-md bg-surface-2 px-3 py-1 text-sm"
                      onClick={() =>
                        void getDataStore().restoreSolves([solve.id])
                      }
                    >
                      Restore
                    </button>
                  </div>
                );
              }}
            />
          )}
          {(data.deletedSolves.length > 0 ||
            data.deletedSessions.length > 0) && (
            <div className="flex flex-col gap-2 border-t border-surface-2 p-4">
              {data.deletedSessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between text-sm"
                >
                  <span>Deleted session: {s.name}</span>
                  <button
                    type="button"
                    className="rounded-md bg-surface-2 px-3 py-1"
                    onClick={() => void getDataStore().restoreSession(s.id)}
                  >
                    Restore
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="rounded-lg bg-holding px-4 py-2 font-semibold text-white"
                onClick={() => setConfirmEmpty(true)}
              >
                Empty trash
              </button>
            </div>
          )}
        </>
      ) : bCompsim ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {currentRound && (
            <div
              role="list"
              aria-label="Current round"
              className="mb-3 grid grid-cols-3 gap-2.5"
            >
              {currentRound.solves.map((solve) => (
                <TimeCell
                  key={solve.id}
                  sText={solveText(solve, nDp)}
                  bSelecting={false}
                  bSelected={false}
                  onTap={() => setDetailId(solve.id)}
                  onLongPress={() => setMenuSolveId(solve.id)}
                />
              ))}
            </div>
          )}
          <div
            role="list"
            aria-label="Rounds"
            className="flex flex-col gap-2.5"
          >
            {aOlderRounds.map((round) => (
              <RoundBar
                key={round.roundId}
                round={round}
                nDp={nDp}
                onOpen={() => openRound(round)}
                onMenu={() => setMenuRound(round)}
              />
            ))}
          </div>
          {aRounds.length === 0 && (
            <p className="p-6 text-center text-muted">No solves yet.</p>
          )}
        </div>
      ) : aSolves.length === 0 ? (
        <p className="p-6 text-center text-muted">
          {nTotal === 0 ? "No solves yet." : "No matching solves."}
        </p>
      ) : (
        <VirtualList
          sLabel="Solves"
          sRowRole="none"
          nCount={nRows}
          nRowHeight={N_CELL + N_GAP}
          getKey={(i) => aSolves[i * N_COLUMNS]?.id ?? String(i)}
          renderRow={renderRow}
        />
      )}

      {/* Sort and filter (CubeTime's menu) plus the trash (Timeroni's soft delete). */}
      <Modal
        sTitle="Sort and filter"
        bOpen={bSortMenu}
        onClose={() => setSortMenu(false)}
      >
        <div className="flex flex-col gap-1" data-testid="sort-menu">
          {session?.type === "multiphase" && (
            <MenuSection sTitle="Phase">
              {Array.from({ length: (session.nPhases ?? 2) + 1 }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  className={S_MENU_ITEM}
                  aria-pressed={options.nPhase === i}
                  onClick={() => patch({ nPhase: i })}
                >
                  {i === 0 ? "All phases" : `Phase ${i}`}
                </button>
              ))}
            </MenuSection>
          )}
          <MenuSection sTitle="Sort by">
            {(["date", "time"] as const).map((sort) => (
              <button
                key={sort}
                type="button"
                className={S_MENU_ITEM}
                aria-pressed={options.sortBy === sort}
                onClick={() => patch({ sortBy: sort })}
              >
                {sort === "date" ? "Date" : "Time"}
              </button>
            ))}
          </MenuSection>
          <MenuSection sTitle="Order by">
            {([true, false] as const).map((bAsc) => (
              <button
                key={String(bAsc)}
                type="button"
                className={S_MENU_ITEM}
                aria-pressed={options.bAscending === bAsc}
                onClick={() => patch({ bAscending: bAsc })}
              >
                {bAsc ? "Ascending" : "Descending"}
              </button>
            ))}
          </MenuSection>
          <MenuSection sTitle="Filters">
            <label className="flex items-center justify-between py-2.5">
              Has Penalty
              <input
                type="checkbox"
                className="h-5 w-5 accent-accent"
                checked={options.bHasPenalty}
                onChange={(e) => patch({ bHasPenalty: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between py-2.5">
              Has Comment
              <input
                type="checkbox"
                className="h-5 w-5 accent-accent"
                checked={options.bHasComment}
                onChange={(e) => patch({ bHasComment: e.target.checked })}
              />
            </label>
          </MenuSection>
          <MenuSection sTitle="Trash">
            <button
              type="button"
              className={S_MENU_ITEM}
              onClick={() => {
                setSortMenu(false);
                endSelection();
                setTrash(true);
              }}
            >
              Trash ({data.deletedSolves.length})
            </button>
          </MenuSection>
          <button
            type="button"
            className="mt-2 self-end rounded-lg bg-accent px-4 py-2 font-semibold text-white"
            onClick={() => setSortMenu(false)}
          >
            Done
          </button>
        </div>
      </Modal>

      {/* Long press on a time (CubeTime's context menu). */}
      <Modal
        sTitle={
          menuSolve
            ? solveText(menuSolve, nDp)
            : "Solve"
        }
        bOpen={menuSolve !== null}
        onClose={() => setMenuSolveId(null)}
      >
        {menuSolve && (
          <div className="flex flex-col gap-1" data-testid="solve-menu">
            <button
              type="button"
              className={S_MENU_ITEM}
              onClick={() => {
                void copySolves([menuSolve.id]);
                setMenuSolveId(null);
              }}
            >
              Copy
            </button>
            {!bMulti && (
            <MenuSection sTitle="Penalty">
              {penaltyButtons(
                menuSolve.penalty,
                (p) => void getDataStore().setPenalty(menuSolve.id, p),
              )}
            </MenuSection>
            )}
            {!bCompsim && (
              <MenuSection sTitle="Move To">
                {moveButtons((sTarget) => {
                  void moveIds([menuSolve.id], sTarget);
                  setMenuSolveId(null);
                })}
              </MenuSection>
            )}
            <button
              type="button"
              className={`${S_MENU_ITEM} mt-2 text-holding`}
              onClick={() => {
                if (settings.bPromptDelete) {
                  setConfirm("deleteOne");
                } else {
                  void deleteIds([menuSolve.id]);
                  setMenuSolveId(null);
                }
              }}
            >
              Delete
            </button>
          </div>
        )}
      </Modal>

      {/* Long press on an older comp sim round. */}
      <Modal
        sTitle="Round"
        bOpen={menuRound !== null}
        onClose={() => setMenuRound(null)}
      >
        <button
          type="button"
          className={`${S_MENU_ITEM} text-holding`}
          onClick={() => {
            if (menuRound) void deleteIds(menuRound.solves.map((s) => s.id));
            setMenuRound(null);
          }}
        >
          Delete Solve Group
        </button>
      </Modal>

      {/* Select mode actions (ellipsis menu). */}
      <Modal
        sTitle={mSelected.size === 0 ? "Session" : `${mSelected.size} selected`}
        bOpen={bSelectMenu}
        onClose={() => setSelectMenu(false)}
      >
        <div className="flex flex-col gap-1" data-testid="selection-menu">
          {mSelected.size === 0 ? (
            <button
              type="button"
              className={`${S_MENU_ITEM} text-holding`}
              onClick={() => setConfirm("clear")}
            >
              Clear Session
            </button>
          ) : (
            <>
              <button
                type="button"
                className={S_MENU_ITEM}
                onClick={() => {
                  void copySolves([...mSelected]);
                  setSelectMenu(false);
                }}
              >
                Copy
              </button>
              {!bMulti && (
              <MenuSection sTitle="Penalty">
                {penaltyButtons(null, (p) => {
                  void setPenalties([...mSelected], p);
                  endSelection();
                })}
              </MenuSection>
              )}
              <MenuSection sTitle="Move To">
                {moveButtons((sTarget) => {
                  void moveIds([...mSelected], sTarget);
                  endSelection();
                })}
              </MenuSection>
              <button
                type="button"
                className={`${S_MENU_ITEM} mt-2 text-holding`}
                onClick={() => {
                  if (settings.bPromptDelete) {
                    setConfirm("deleteSelected");
                  } else {
                    void deleteIds([...mSelected]);
                    endSelection();
                  }
                }}
              >
                Delete
              </button>
            </>
          )}
        </div>
      </Modal>

      <Modal
        sTitle={confirm === "clear" ? "Clear session?" : "Confirm Delete"}
        bOpen={confirm !== null}
        onClose={() => setConfirm(null)}
      >
        <p className="mb-4 text-sm text-muted">
          {confirm === "clear"
            ? "Are you sure you want to continue? This will delete every solve in this session!"
            : confirm === "deleteSelected"
              ? "Are you sure you want to delete the selected solves?"
              : "Are you sure you want to delete this solve?"}{" "}
          Deleted solves stay in the trash.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded-lg px-4 py-2"
            onClick={() => setConfirm(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-lg bg-holding px-4 py-2 font-semibold text-white"
            onClick={() => {
              if (confirm === "clear")
                void deleteIds(data.solves.map((s) => s.id));
              if (confirm === "deleteSelected") void deleteIds([...mSelected]);
              if (confirm === "deleteOne" && menuSolve)
                void deleteIds([menuSolve.id]);
              setConfirm(null);
              setMenuSolveId(null);
              if (confirm !== "deleteOne") endSelection();
            }}
          >
            {confirm === "clear" ? "Confirm" : "Delete"}
          </button>
        </div>
      </Modal>

      <SolveDetail
        solve={detail}
        onClose={() => setDetailId(null)}
        onDeleted={(sId) => setUndoIds([sId])}
      />
      <StatsDetail
        average={average}
        aSolvesOldestFirst={aOldestFirst}
        event={session?.event ?? "333"}
        onClose={() => setAverage(null)}
        onSelectSolve={(sId) => {
          setAverage(null);
          setDetailId(sId);
        }}
      />

      <Modal
        sTitle="Empty trash?"
        bOpen={bConfirmEmpty}
        onClose={() => setConfirmEmpty(false)}
      >
        <p className="mb-4 text-sm text-muted">
          Deleted solves and sessions are removed permanently from this device.
          This cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded-lg px-4 py-2"
            onClick={() => setConfirmEmpty(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-lg bg-holding px-4 py-2 font-semibold text-white"
            onClick={() =>
              void getDataStore()
                .emptyTrash()
                .then(() => setConfirmEmpty(false))
            }
          >
            Empty trash
          </button>
        </div>
      </Modal>

      {aUndoIds && (
        <UndoToast
          key={aUndoIds.join(",")}
          sMessage={
            aUndoIds.length === 1
              ? "Solve deleted."
              : `${aUndoIds.length} solves deleted.`
          }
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
