"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon } from "@/components/Icons";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { RoomSwitch, S_PRIMARY } from "@/components/tools/RoomParts";
import { RoomTimer, type RoomResult, type RoomTimerTexts } from "@/components/tools/RoomTimer";
import { SessionSelect, useSaveToSession } from "@/components/tools/SaveToSession";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { launchConfetti } from "@/lib/platform/confetti";
import type { NewSolveInput } from "@/lib/data/dataStore";
import { countFmcMoves } from "@/lib/scramble/fmc";
import { countKindOf, getEvent } from "@/lib/scramble/events";
import { multiPenalty } from "@/lib/stats/multi";
import { formatMs, N_MS_PER_MOVE } from "@/lib/timer/time";
import { callWeekly, loadOpenAttempt, problemText, saveOpenAttempt, type OpenAttempt, type WeeklyProblem } from "@/lib/weekly/client";
import type { WeeklyEventState, WeeklyRankingRow, WeeklyRequest } from "@/lib/weekly/protocol";
import { timeLeftText, weekDatesText, weekEndMs, weeklyFormat, type WeeklyEventId } from "@/lib/weekly/rules";
import { CubesPicker, FmcAttempt, MultiAttempt } from "./CountAttempts";

const T: RoomTimerTexts = {
  scrambleLoading: "",
  running: "Tap anywhere to stop",
  tapStart: "Hold and release to start",
  waitingFor: () => "",
  sent: "",
  redo: "",
  send: "Send",
  typed: "Enter time",
  typedPh: "9.52, 952 or DNF",
  typedOff: "Back to the timer",
};

type AttemptResult = RoomResult & { nSolved?: number; sSolution?: string };
type SendResult = (result: AttemptResult) => Promise<boolean>;

/** The attempt as a solve of a session, as the timer screen saves it. */
function asSolve(event: WeeklyEventId, aScrambles: readonly string[], result: AttemptResult): NewSolveInput {
  const { nTimeMs, penalty, nSolved = 0, sSolution } = result;
  const scramble = aScrambles.join("\n");
  const kind = countKindOf(event);
  if (kind === "fmc") return { timeMs: penalty === "dnf" ? 0 : countFmcMoves(sSolution ?? "").nMoves * N_MS_PER_MOVE, penalty, scramble, ...(sSolution ? { comment: sSolution.trim() } : {}) };
  if (kind === "multi") {
    const multi = { solved: nSolved, attempted: aScrambles.length };
    return { timeMs: nTimeMs, penalty: penalty === "dnf" ? "dnf" : multiPenalty(multi), scramble, multi };
  }
  return { timeMs: nTimeMs, penalty, scramble };
}

/** Own solves, the next one outlined. */
function Attempts({ aAttempts, nAttempts, bNext }: { aAttempts: readonly string[]; nAttempts: number; bNext: boolean }) {
  return (
    <ol className="grid auto-cols-fr grid-flow-col gap-1.5" aria-label="Your solves" data-testid="wc-attempts">
      {Array.from({ length: nAttempts }, (_, i) => {
        const sText = aAttempts[i];
        return (
          <li
            key={i}
            className={`flex h-12 min-w-0 items-center justify-center rounded-xl bg-surface font-mono font-semibold shadow-sm ${nAttempts === 5 && (sText?.length ?? 0) > 6 ? "text-[12px]" : "text-[15px]"} ${bNext && i === aAttempts.length ? "outline-2 outline-accent" : ""}`}
          >
            {sText ?? <span className="text-muted">{i + 1}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** A tap on a person shows their single solves (user request). */
function Ranking({ aRows, bAdmin, onRemove }: { aRows: readonly WeeklyRankingRow[]; bAdmin: boolean; onRemove: (row: WeeklyRankingRow) => void }) {
  const [nOpen, setOpen] = useState<number | null>(null);
  if (aRows.length === 0) return <p className="rounded-3xl bg-surface p-6 text-center text-muted shadow-sm">No results in the ranking yet.</p>;
  return (
    <ol className="rounded-3xl bg-surface px-4 py-1 shadow-sm" aria-label="Ranking" data-testid="wc-ranking">
      {aRows.map((row, i) => (
        <li key={i} className="border-b border-surface-2 last:border-0">
          <button type="button" className={`flex min-h-[46px] w-full items-center gap-3 text-left ${row.bMe ? "font-bold text-accent-text" : ""}`} aria-expanded={nOpen === i} onClick={() => setOpen(nOpen === i ? null : i)}>
            <span className={`w-7 shrink-0 text-right tabular-nums ${row.bMe ? "" : "text-muted"}`}>{row.nPlace}</span>
            <span className="min-w-0 flex-1 truncate">{row.sName}</span>
            <span className="shrink-0 font-mono">{row.sValue}</span>
          </button>
          {nOpen === i && (
            <div className="flex flex-col gap-2 pb-3 pl-10" data-testid="wc-solves">
              <p className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[15px]">
                {row.aAttempts.map((sText, n) => (
                  <span key={n}>{sText}</span>
                ))}
              </p>
              {(row.sWcaId || bAdmin) && (
                <p className="flex gap-5 text-sm font-semibold">
                  {row.sWcaId && (
                    <a href={`https://www.worldcubeassociation.org/persons/${row.sWcaId}`} target="_blank" rel="noreferrer" className="py-1 text-accent-text">
                      WCA profile
                    </a>
                  )}
                  {bAdmin && row.sUserId && (
                    <button type="button" className="py-1 text-holding" onClick={() => onRemove(row)}>
                      Remove
                    </button>
                  )}
                </p>
              )}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function Notice({ state }: { state: WeeklyEventState }) {
  if (state.status === "ok") return null;
  const bReview = state.status === "review";
  return (
    <div className="rounded-2xl bg-warn-8/20 px-4 py-3 text-[15px]" role="status" data-testid="wc-notice">
      <p className="font-bold">{bReview ? "Not in the ranking yet" : "Not in the ranking"}</p>
      <p>
        {!bReview
          ? "An admin has removed this result."
          : state.sOfficial
            ? `Your ${state.sValue ?? "result"} is much better than your official ${state.sOfficial}. An admin will check it.`
            : "This result is unusually fast. An admin will check it."}
      </p>
    </div>
  );
}

/** One event of a week: own solves on top, the timer below; after the last solve the ranking takes its place. */
export function WeeklyEvent({ nWeek, event, bAdmin, onClose }: { nWeek: number; event: WeeklyEventId; bAdmin: boolean; onClose: () => void }) {
  const [state, setState] = useState<WeeklyEventState | null>(null);
  const [open, setOpenState] = useState<OpenAttempt | null>(null);
  const [problem, setProblem] = useState<WeeklyProblem | null>(null);
  const [sNote, setNote] = useState<string | null>(null);
  const [bBusy, setBusy] = useState(false);
  const [nCubes, setCubes] = useState(5);
  /** Server clock minus this device's clock (the FMC hour). */
  const [nClockOffset, setClockOffset] = useState(0);
  const openRef = useRef<OpenAttempt | null>(null);
  const { choice: saveChoice, change: changeSaveChoice, sStatus: sSaveStatus, save } = useSaveToSession("weekly");
  const { nAttempts, sName } = weeklyFormat(event);
  const kind = countKindOf(event);

  const setOpen = (next: OpenAttempt | null) => {
    openRef.current = next;
    setOpenState(next);
  };
  /** Kept on the device: a reload goes on with the same attempt. */
  const keep = (patch: Partial<OpenAttempt>) => {
    if (!openRef.current) return;
    setOpen({ ...openRef.current, ...patch });
    saveOpenAttempt(event, openRef.current);
  };
  const show = (next: WeeklyEventState) => {
    setClockOffset(next.nNow - Date.now());
    setState(next);
    setProblem(null);
    setOpen(next.open ? loadOpenAttempt(nWeek, event, next.open.n) : null);
    if (!next.open) saveOpenAttempt(event, null);
  };
  const send = async (request: WeeklyRequest & { action: "event" | "start" | "result" }): Promise<WeeklyEventState | null> => {
    setBusy(true);
    const answer = await callWeekly(request);
    setBusy(false);
    if (answer.bOk) {
      show(answer.state);
      return answer.state;
    }
    setProblem(answer.code);
    // Somewhere else the event went on, or the week ended while the page was open: show how it stands now.
    if (answer.code === "changed" || answer.code === "over") {
      const now = await callWeekly({ action: "event", week: nWeek, event });
      if (now.bOk) show(now.state);
      setProblem(answer.code);
    }
    return null;
  };
  const start = (n: number) => send({ action: "start", week: nWeek, event, n, ...(kind === "multi" ? { nCubes } : {}) });

  const load = async () => {
    const next = await send({ action: "event", week: nWeek, event });
    // The page went away while the timer ran: there is no time for this solve.
    if (next?.open && openRef.current?.bRunning && !openRef.current.pending) {
      const { n, aScrambles } = next.open;
      if (!(await send({ action: "result", week: nWeek, event, n, nTimeMs: 0, penalty: "dnf" }))) return;
      setNote(`The timer was still running when you left, so solve ${n} is a DNF.`);
      await save(event, asSolve(event, aScrambles, { nTimeMs: 0, penalty: "dnf" }));
    }
  };
  const loadRef = useRef(load);
  useEffect(() => {
    void loadRef.current();
  }, []);

  const submit: SendResult = async (result) => {
    if (!state?.open) return false;
    const { n, aScrambles } = state.open;
    setNote(null);
    const next = await send({ action: "result", week: nWeek, event, n, ...result });
    if (!next) return false;
    await save(event, asSolve(event, aScrambles, result));
    if (next.sValue !== null) {
      if (next.aRanking?.find((row) => row.bMe)?.nPlace === 1) launchConfetti(window.innerWidth / 2, window.innerHeight * 0.4);
    } else if (kind === null) {
      // The next scramble comes by itself; if that fails, "Show scramble" is there.
      await start(n + 1);
    }
    return true;
  };

  const remove = async (row: WeeklyRankingRow) => {
    if (!window.confirm(`Remove ${row.sName}'s ${row.sValue} from the ranking?`)) return;
    try {
      const response = await fetch("/api/admin/weekly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nWeek, event, sUserId: row.sUserId, action: "remove" }) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await load();
    } catch (error: unknown) {
      setNote(`Not removed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const nNow = state?.nNow ?? 0;
  const nNext = (state?.aAttempts.length ?? 0) + 1;
  let body: ReactNode = null;
  if (!state)
    body = problem ? (
      <button type="button" className={S_PRIMARY} onClick={() => void load()}>
        Try again
      </button>
    ) : (
      <p className="pt-6 text-center text-muted" role="status">
        Loading...
      </p>
    );
  else if (state.aRanking && !state.open) body = <Ranking aRows={state.aRanking} bAdmin={bAdmin} onRemove={(row) => void remove(row)} />;
  else {
    const attempt = state.open;
    const card = (children: ReactNode) => <section className="flex min-h-[380px] flex-1 flex-col rounded-[26px] bg-surface p-3.5 shadow-sm">{children}</section>;
    if (!attempt || !open)
      body = card(
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <p className="text-lg font-bold">{nAttempts === 1 ? "Your attempt" : `Solve ${nNext} of ${nAttempts}`}</p>
          {kind === "multi" && <CubesPicker nCubes={nCubes} onChange={setCubes} />}
          <p className="max-w-[280px] text-[15px] text-muted">
            {kind === "fmc" ? "Your hour starts as soon as you see the scramble." : kind === "multi" ? "You get one attempt. It counts once you see the scrambles." : "Once you see the scramble, the solve counts."}
          </p>
          <button type="button" className={`${S_PRIMARY} max-w-[280px]`} disabled={bBusy} onClick={() => void start(nNext)}>
            {bBusy ? "One moment..." : kind === "multi" ? "Show scrambles" : "Show scramble"}
          </button>
        </div>,
      );
    else if (kind === "fmc")
      body = card(
        <FmcAttempt key={attempt.n} sScramble={attempt.aScrambles[0] ?? ""} nStart={attempt.nStartedAt - nClockOffset} sKept={open.sSolution} bBusy={bBusy} onKeep={(sSolution) => keep({ sSolution })} onSend={(sSolution) => void submit({ nTimeMs: 0, penalty: sSolution === null ? "dnf" : "none", sSolution: sSolution ?? "" })} />,
      );
    else if (kind === "multi")
      body = card(
        <MultiAttempt aScrambles={attempt.aScrambles} nClockStart={open.nClockStart} pending={open.pending} bBusy={bBusy} onClock={(nClockStart) => keep({ nClockStart })} onTime={(nTimeMs) => keep({ nClockStart: null, pending: { nTimeMs, penalty: "none" } })} onSend={(result) => void submit(result)} />,
      );
    else {
      const sScramble = attempt.aScrambles[0] ?? "";
      body = card(
        <RoomTimer
          key={attempt.n}
          t={T}
          formatTime={(nMs) => (Number.isFinite(nMs) && nMs >= 0 ? formatMs(nMs, 2) : "DNF")}
          sTestPrefix="wc"
          sScramble={sScramble}
          bCanStart
          bFinal
          bNoInspection={event.endsWith("bf")}
          initialPending={open.pending}
          onPending={(pending) => keep({ pending, bRunning: false })}
          onRunning={() => keep({ bRunning: true })}
          nMyMs={null}
          aWaitingFor={[]}
          nRound={attempt.n}
          onSubmit={(_, result) => submit(result)}
          onActive={() => undefined}
          onOwnResult={() => undefined}
          note={
            <div className="flex h-[112px] w-[176px] items-center justify-center pt-1" data-testid="wc-image">
              <ScramblePreview puzzle={getEvent(event).puzzle} scramble={sScramble} />
            </div>
          }
        />,
      );
    }
  }

  return (
    <>
      <button type="button" className="flex h-9 items-center gap-0.5 self-start text-accent-text" onClick={onClose}>
        <ChevronLeftIcon />
        All events
      </button>
      <div className="flex items-center gap-3 px-1">
        <PuzzleIcon event={event} nSize={36} />
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl leading-tight font-extrabold">{getEvent(event).name}</h2>
          <p className="text-sm text-muted">
            {sName}
            {state && `, ${nNow >= weekEndMs(nWeek) ? weekDatesText(nWeek) : timeLeftText(nWeek, nNow)}`}
          </p>
        </div>
        {state?.sValue && (
          <p className="font-mono text-2xl font-bold" data-testid="wc-value">
            {state.sValue}
          </p>
        )}
      </div>
      <Attempts aAttempts={state?.aAttempts ?? []} nAttempts={nAttempts} bNext={state !== null && state.sValue === null && nNow < weekEndMs(nWeek)} />
      {(problem ?? sNote) && (
        <p className="rounded-2xl bg-holding/15 px-4 py-2.5 text-[15px]" role="alert" data-testid="wc-problem">
          {problem ? problemText(problem) : sNote}
        </p>
      )}
      {state && <Notice state={state} />}
      {body}
      {state && (!state.aRanking || state.open) && (
        <div className="flex items-center gap-2" data-testid="wc-save">
          <RoomSwitch sLabel="Add to my session" bOn={saveChoice.bOn} onChange={(bOn) => changeSaveChoice({ ...saveChoice, bOn })} />
          {saveChoice.bOn && <SessionSelect tool="weekly" sEvent={event} choice={saveChoice} onChoice={changeSaveChoice} sClassName="h-11 min-w-0 flex-1 rounded-full border-r-[10px] border-transparent bg-surface pl-3 text-[15px] font-bold shadow-sm" />}
        </div>
      )}
      {sSaveStatus && (
        <p className="px-1 text-[13px] text-muted" role="status" data-testid="wc-save-status">
          {sSaveStatus}
        </p>
      )}
    </>
  );
}
