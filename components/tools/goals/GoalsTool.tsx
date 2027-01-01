"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronRightIcon, TargetIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { getDataStore, useData } from "@/lib/data/client";
import type { Session } from "@/lib/db/schema";
import { loadProgress, type GoalToday } from "@/lib/goals/client";
import { A_GOAL_TYPES, goalTitle, M_AVERAGE_SIZES, N_MAX_GOALS, type Goal, type GoalProgress, type GoalType } from "@/lib/goals/goals";
import { isTimeGoal } from "@/lib/goals/history";
import { A_EVENTS, type EventId } from "@/lib/scramble/events";
import { getServerSettings, getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";
import { formatStat, precisionFor } from "@/lib/stats/format";
import { parseManualTime } from "@/lib/timer/manualEntry";
import { formatMs } from "@/lib/timer/time";
import { GoalHistory } from "./GoalHistory";

const M_TYPE_LABEL: Record<GoalType, string> = { solves: "Solves", avg: "Average", single: "Single", mean: "Mean", minutes: "Minutes" };
const S_FIELD = "w-full rounded-lg border border-black/10 bg-surface-2 px-2.5 py-1.5 dark:border-white/10";

const eventName = (event: EventId) => A_EVENTS.find((e) => e.id === event)?.name ?? event;
/** Sessions whose solves can count for an event (playground sessions mix events; each solve keeps its own). */
const sessionsFor = (aSessions: readonly Session[], event: EventId) => aSessions.filter((s) => s.type !== "timeronly" && (s.event === event || s.type === "playground"));

/**
 * Goals tool (user request, approved prototype "Timeroni Tools", without the challenge calendar): daily goals
 * that count today's solves of linked sessions. The timer shows a pop-up when one is reached.
 */
export function GoalsTool({ onClose }: { onClose: () => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const data = useData();
  const aGoals = settings.goals;
  const [mProgress, setProgress] = useState<Map<string, GoalToday>>(new Map());
  const [editing, setEditing] = useState<Goal | "new" | null>(null);
  const [history, setHistory] = useState<Goal | null>(null);
  const nDp = settings.nTimesDp;

  // Recomputed when goals, solves (also another session's, via sync) or the day boundary change.
  useEffect(() => {
    let bCurrent = true;
    loadProgress(aGoals)
      .then((m) => {
        if (bCurrent) setProgress(m);
      })
      .catch((error: unknown) => getDataStore().logError("Goals", String(error)));
    return () => {
      bCurrent = false;
    };
  }, [aGoals, data.solves, settings.nDayStartHour]);

  const nDone = aGoals.filter((g) => mProgress.get(g.id)?.bDone).length;
  const sessionName = (sId: string) => data.sessions.find((s) => s.id === sId)?.name;

  const valueText = (goal: Goal, progress: GoalProgress | undefined): string => {
    if (progress?.bDone) return "Done";
    const nValue = progress?.nValue ?? null;
    if (goal.type === "solves") return `${nValue ?? 0} / ${goal.nCount}`;
    if (goal.type === "minutes") return `${Math.floor(nValue ?? 0)} / ${goal.nCount} min`;
    if (nValue === null) return goal.type === "mean" ? `0 / ${goal.nCount} solves` : "-";
    return `best ${formatStat(nValue, precisionFor(goal.event, nDp), goal.type === "single")}`;
  };

  // Time goals: how many solves it took today.
  const todayText = (today: GoalToday | undefined): string => {
    if (!today || today.nSolves === 0) return "No solves today";
    if (today.nReachedAfter !== null) return `Reached after ${today.nReachedAfter} ${today.nReachedAfter === 1 ? "solve" : "solves"}`;
    return `${today.nSolves} ${today.nSolves === 1 ? "solve" : "solves"} so far today`;
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="goals">
      <ToolHeader sName="Goals" icon={<TargetIcon />} onClose={onClose} />
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-2.5 overflow-y-auto px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-medium text-muted" data-testid="goals-today">
            {aGoals.length > 0 ? `TODAY · ${nDone} OF ${aGoals.length} DONE` : "TODAY"}
          </h2>
          {aGoals.length < N_MAX_GOALS && (
            <button type="button" className="rounded-full bg-accent px-3 py-1 text-sm font-semibold text-white" onClick={() => setEditing("new")}>
              + Goal
            </button>
          )}
        </div>
        {aGoals.length === 0 && (
          <div className="rounded-xl bg-surface p-4 text-muted">
            <p className="font-semibold text-fg">No goals yet</p>
            <p className="mt-1 text-sm">
              Set a goal for every day, for example 30 FTO solves or an OH Ao12 sub 15, and link the sessions that count. The timer tells you when you reach it.
            </p>
          </div>
        )}
        <ul className="flex flex-col gap-2.5">
          {aGoals.map((goal) => {
            const progress = mProgress.get(goal.id);
            const bDone = progress?.bDone === true;
            const aNames = goal.aSessionIds.map(sessionName).filter((s): s is string => s !== undefined);
            return (
              <li key={goal.id} className="overflow-hidden rounded-xl bg-surface shadow-sm">
                <button type="button" className="flex w-full flex-col gap-1.5 p-3 text-left" onClick={() => setEditing(goal)} data-testid="goal">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[17px] font-semibold">{goalTitle(goal, (n) => formatMs(n, 2))}</span>
                    <span className={`shrink-0 font-mono text-sm ${bDone ? "font-semibold text-ready" : "text-muted"}`} data-testid="goal-value">
                      {valueText(goal, progress)}
                    </span>
                  </span>
                  <span className="block h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                    <span
                      className={`block h-full rounded-full transition-[width] duration-500 ${bDone ? "bg-ready" : "bg-linear-to-r from-gradient-from to-gradient-to"}`}
                      style={{ width: `${Math.round((progress?.nFraction ?? 0) * 100)}%` }}
                    />
                  </span>
                  <span className="flex flex-wrap gap-1 text-xs text-muted">
                    <span className="rounded-full bg-surface-2 px-2 py-0.5">{eventName(goal.event)}</span>
                    {aNames.length === 0 ? (
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-warn-12">No session linked</span>
                    ) : (
                      aNames.map((sName, i) => (
                        <span key={i} className="rounded-full bg-surface-2 px-2 py-0.5">
                          {sName}
                        </span>
                      ))
                    )}
                  </span>
                </button>
                {isTimeGoal(goal) && (
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between gap-2 border-t border-black/5 px-3 text-left text-sm dark:border-white/10"
                    onClick={() => setHistory(goal)}
                    data-testid="goal-history-open"
                  >
                    <span>{todayText(progress)}</span>
                    <span className="flex shrink-0 items-center gap-1 font-medium text-accent-text">
                      History <ChevronRightIcon width="12" height="12" aria-hidden="true" />
                    </span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {aGoals.length > 0 && <p className="px-1 text-xs text-muted">Goals start over every day{settings.nDayStartHour > 0 ? ` at ${settings.nDayStartHour}:00` : " at midnight"} (Settings, Day Starts At).</p>}
      </div>
      <GoalHistory goal={history} onClose={() => setHistory(null)} />
      <GoalSheet
        goal={editing}
        aSessions={data.sessions}
        sActiveSessionId={data.activeSession?.id ?? null}
        onClose={() => setEditing(null)}
        onSave={(goal) => {
          const aNext = aGoals.some((g) => g.id === goal.id) ? aGoals.map((g) => (g.id === goal.id ? goal : g)) : [...aGoals, goal];
          updateSettings({ goals: aNext });
          setEditing(null);
        }}
        onDelete={(sId) => {
          updateSettings({ goals: aGoals.filter((g) => g.id !== sId) });
          setEditing(null);
        }}
      />
    </div>
  );
}

interface SheetProps {
  goal: Goal | "new" | null;
  aSessions: readonly Session[];
  sActiveSessionId: string | null;
  onClose: () => void;
  onSave: (goal: Goal) => void;
  onDelete: (sId: string) => void;
}

function GoalSheet({ goal, aSessions, sActiveSessionId, onClose, onSave, onDelete }: SheetProps) {
  return (
    <Modal sTitle={goal === "new" ? "New Goal" : "Edit Goal"} bOpen={goal !== null} onClose={onClose}>
      {goal !== null && <GoalForm key={goal === "new" ? "new" : goal.id} goal={goal} aSessions={aSessions} sActiveSessionId={sActiveSessionId} onSave={onSave} onDelete={onDelete} />}
    </Modal>
  );
}

function GoalForm({ goal, aSessions, sActiveSessionId, onSave, onDelete }: Omit<SheetProps, "goal" | "onClose"> & { goal: Goal | "new" }) {
  const active = aSessions.find((s) => s.id === sActiveSessionId);
  const initial: Goal =
    goal === "new"
      ? { id: crypto.randomUUID(), type: "solves", nCount: 30, event: active?.event ?? "333", aSessionIds: active && active.type !== "timeronly" ? [active.id] : [] }
      : goal;
  const [type, setType] = useState<GoalType>(initial.type);
  const [sCount, setCount] = useState(String(initial.nCount));
  const [nAvgSize, setAvgSize] = useState<number>(initial.type === "avg" ? initial.nCount : 12);
  const [sTarget, setTarget] = useState(initial.nTargetMs ? (initial.event === "333fm" ? String(Math.round(initial.nTargetMs / 1000)) : formatMs(initial.nTargetMs, 2)) : "");
  const [event, setEvent] = useState<EventId>(initial.event);
  const [aIds, setIds] = useState<string[]>(initial.aSessionIds);
  const [sError, setError] = useState<string | null>(null);
  const aChoices = sessionsFor(aSessions, event);
  const bTime = type === "avg" || type === "single" || type === "mean";
  const bCount = type === "solves" || type === "minutes" || type === "mean";

  const save = () => {
    const nCount = type === "avg" ? nAvgSize : Number(sCount);
    if (bCount && (!Number.isInteger(nCount) || nCount < 1 || nCount > 10_000)) return setError(type === "minutes" ? "Enter the minutes (1 or more)." : "Enter the number of solves (1 or more).");
    // FMC: the target is a move count (stored as moves x 1000, as the results).
    const nMoves = event === "333fm" && /^\d{1,2}$/.test(sTarget.trim()) ? Number(sTarget.trim()) : null;
    const parsed = bTime ? (event === "333fm" ? (nMoves !== null && nMoves > 0 ? { nTimeMs: nMoves * 1000, penalty: "none" as const } : null) : parseManualTime(sTarget)) : null;
    if (bTime && (!parsed || parsed.penalty !== "none")) return setError(event === "333fm" ? "Enter the move count to beat, e.g. 30." : "Enter the time to beat, e.g. 11.80 or 1:05.20.");
    const aLinked = aIds.filter((sId) => aChoices.some((s) => s.id === sId));
    if (aLinked.length === 0) return setError("Link at least one session.");
    onSave({ id: initial.id, type, nCount, event, aSessionIds: aLinked, ...(parsed ? { nTargetMs: parsed.nTimeMs } : {}) });
  };

  return (
    <form
      className="flex flex-col gap-3"
      data-testid="goal-form"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] font-medium text-muted">TYPE</legend>
        <div className="flex flex-wrap gap-1.5">
          {A_GOAL_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={t === type}
              className={`rounded-full px-3 py-1 text-sm font-medium ${t === type ? "bg-accent text-white" : "bg-surface-2 text-muted"}`}
              onClick={() => setType(t)}
            >
              {M_TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex gap-2">
        {type === "avg" && (
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-[13px] font-medium text-muted">AVERAGE</span>
            <select className={S_FIELD} value={nAvgSize} onChange={(e) => setAvgSize(Number(e.target.value))}>
              {M_AVERAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  Ao{n}
                </option>
              ))}
            </select>
          </label>
        )}
        {bCount && (
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-[13px] font-medium text-muted">{type === "minutes" ? "MINUTES SOLVING" : type === "mean" ? "AT LEAST SOLVES" : "NUMBER OF SOLVES"}</span>
            <input className={S_FIELD} inputMode="numeric" autoComplete="off" value={sCount} onChange={(e) => setCount(e.target.value)} />
          </label>
        )}
        {bTime && (
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-[13px] font-medium text-muted">{event === "333fm" ? "SUB (MOVES)" : "SUB"}</span>
            <input className={`${S_FIELD} font-mono`} inputMode={event === "333fm" ? "numeric" : "decimal"} autoComplete="off" placeholder={event === "333fm" ? "30" : "11.80"} value={sTarget} onChange={(e) => setTarget(e.target.value)} />
          </label>
        )}
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-[13px] font-medium text-muted">EVENT</span>
        <select
          className={S_FIELD}
          value={event}
          onChange={(e) => {
            const next = e.target.value as EventId;
            setEvent(next);
            setIds((a) => a.filter((sId) => sessionsFor(aSessions, next).some((s) => s.id === sId)));
          }}
        >
          {/* MultiBLD results are cubes and points, not times: no goals for it. */}
          {A_EVENTS.filter((ev) => ev.id !== "333mbf").map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="flex flex-col">
        <legend className="mb-1 text-[13px] font-medium text-muted">COUNTS SOLVES FROM</legend>
        {aChoices.length === 0 && <p className="text-sm text-muted">No session of this event yet.</p>}
        {aChoices.map((session) => (
          <label key={session.id} className="flex items-center gap-2.5 py-1.5">
            <input
              type="checkbox"
              className="h-[18px] w-[18px] accent-accent"
              checked={aIds.includes(session.id)}
              onChange={(e) => setIds((a) => (e.target.checked ? [...a, session.id] : a.filter((s) => s !== session.id)))}
            />
            <span className="min-w-0 truncate">{session.name}</span>
            {session.type === "playground" && <span className="text-xs text-muted">(only its {eventName(event)} solves)</span>}
          </label>
        ))}
      </fieldset>
      {sError && (
        <p className="text-sm text-holding" role="alert">
          {sError}
        </p>
      )}
      <button type="submit" className="rounded-xl bg-accent py-2.5 font-semibold text-white">
        Save Goal
      </button>
      {goal !== "new" && (
        <button type="button" className="rounded-xl bg-surface-2 py-2.5 font-semibold text-holding" onClick={() => onDelete(goal.id)}>
          Delete Goal
        </button>
      )}
    </form>
  );
}
