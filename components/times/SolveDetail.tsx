"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CircleCheckIcon, CircleXIcon } from "@/components/Icons";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { Modal } from "@/components/Modal";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { getDataStore, useData } from "@/lib/data/client";
import { N_COMMENT_MAX, type Solve } from "@/lib/db/schema";
import { getEvent } from "@/lib/scramble/events";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { solveShareText } from "@/lib/stats/shareText";
import { formatMs, type Penalty, type Precision } from "@/lib/timer/time";
import { precisionFor, solveText } from "@/lib/stats/format";
import { multiPoints, isMultiDnf } from "@/lib/stats/multi";

interface Props {
  solve: Solve | null;
  onClose: () => void;
  onDeleted: (sId: string) => void;
}

/** CubeTime's "Time Detail" sheet. */
export function SolveDetail({ solve, onClose, onDeleted }: Props) {
  // Pending comment edit; saved however the sheet is closed (Done, Escape, backdrop).
  const commitRef = useRef<(() => void) | null>(null);
  const close = () => {
    commitRef.current?.();
    onClose();
  };
  return (
    <Modal sTitle="Time Detail" bOpen={solve !== null} onClose={close}>
      {solve && <DetailBody key={solve.id} solve={solve} commitRef={commitRef} onClose={close} onDeleted={onDeleted} />}
    </Modal>
  );
}

/** "12.345" for today's solves shows the clock time, older ones the date (as in CubeTime). */
function formatWhen(nMs: number): string {
  const date = new Date(nMs);
  const bToday = date.toDateString() === new Date().toDateString();
  return bToday ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : date.toLocaleDateString();
}

function phaseRows(solve: Solve, nDp: Precision): { sSplit: string; sCumulative: string }[] {
  const aPhases = solve.phasesMs;
  if (!aPhases || aPhases.length < 2) return [];
  return aPhases.map((nEnd, i) => ({ sSplit: formatMs(nEnd - (aPhases[i - 1] ?? 0), nDp), sCumulative: formatMs(nEnd, nDp) }));
}

interface BodyProps extends Omit<Props, "solve"> {
  solve: Solve;
  commitRef: RefObject<(() => void) | null>;
}

const S_CARD = "rounded-lg bg-surface-2 p-3";
const S_PENALTY = "flex h-9 min-w-12 items-center justify-center rounded-md px-2 aria-pressed:bg-surface";

function DetailBody({ solve, commitRef, onClose, onDeleted }: BodyProps) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const nDp = precisionFor(solve.event, settings.nTimesDp);
  const data = useData();
  const [sComment, setComment] = useState(solve.comment ?? "");
  const [sStatus, setStatus] = useState<string | null>(null);
  const [bConfirm, setConfirm] = useState(false);
  const event = getEvent(solve.event);
  const session = data.sessions.find((s) => s.id === solve.sessionId) ?? null;
  const aTargets = data.sessions.filter((s) => s.id !== solve.sessionId && s.event === solve.event);
  const aPhases = phaseRows(solve, nDp);

  useEffect(() => {
    commitRef.current = () => {
      if (sComment.trim() !== (solve.comment ?? "")) void getDataStore().setComment(solve.id, sComment);
    };
    return () => {
      commitRef.current = null;
    };
  }, [commitRef, sComment, solve.comment, solve.id]);

  const setPenalty = (penalty: Penalty) => void getDataStore().setPenalty(solve.id, penalty);
  const sText = () => solveShareText(solveText(solve, nDp), solve.scramble, aPhases, sComment);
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
      if (!(error instanceof DOMException && error.name === "AbortError")) setStatus(`Share failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const remove = async () => {
    if (await getDataStore().deleteSolves([solve.id])) {
      commitRef.current = null;
      onDeleted(solve.id);
      onClose();
    }
  };
  const bCanShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto overscroll-contain *:shrink-0" data-testid="solve-detail">
      <div className={S_CARD}>
        <p className="flex items-baseline gap-2">
          <span className="font-mono text-[34px] leading-tight font-bold tabular-nums" data-testid="detail-time">
            {solveText(solve, nDp)}
          </span>
          {solve.multi ? (
            !isMultiDnf(solve.multi) && <span className="text-lg text-muted" data-testid="detail-points">{multiPoints(solve.multi)} points</span>
          ) : (
            solve.penalty !== "none" && solve.timeMs > 0 && <span className="font-mono text-lg text-muted">({formatMs(solve.timeMs, nDp)})</span>
          )}
        </p>
        <hr className="my-2 border-muted/30" />
        <p className="text-sm font-medium">
          <PuzzleIcon event={solve.event} nSize={16} sClassName="mr-1 align-[-2px]" />
          {event.name} <span className="text-muted">|</span> {formatWhen(solve.createdAt)}
        </p>
        <p className="mt-2 font-mono text-[17px] font-semibold break-words whitespace-pre-line select-text">{solve.scramble ? <ScrambleText sScramble={solve.scramble} /> : "Retrieving scramble failed."}</p>
        {solve.scramble && !solve.multi && (
          <div className="mx-auto mt-2 h-40 max-w-60">
            <ErrorBoundary name="Scramble image" bCompact>
              <ScramblePreview puzzle={event.puzzle} scramble={solve.scramble} />
            </ErrorBoundary>
          </div>
        )}
        {/* MultiBLD: the result decides DNF; FMC has no +2 (a move count). */}
        {!solve.multi && (
        <div className="mt-2 flex justify-center gap-2" role="group" aria-label="Penalty">
          <button type="button" aria-label="OK" aria-pressed={solve.penalty === "none"} className={`${S_PENALTY} text-ready`} onClick={() => setPenalty("none")}>
            <CircleCheckIcon />
          </button>
          {solve.event !== "333fm" && (
          <button type="button" aria-label="+2" aria-pressed={solve.penalty === "plus2"} className={`${S_PENALTY} font-mono font-bold text-warn-12`} onClick={() => setPenalty("plus2")}>
            +2
          </button>
          )}
          <button type="button" aria-label="DNF" aria-pressed={solve.penalty === "dnf"} className={`${S_PENALTY} text-holding`} onClick={() => setPenalty("dnf")}>
            <CircleXIcon />
          </button>
        </div>
        )}
      </div>
      <p className="-mt-2 self-end font-mono text-[13px] text-muted/40">Timeroni</p>

      <div className="flex gap-2">
        <button type="button" className="flex-1 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent-text" onClick={() => void copy()}>
          Copy Solve
        </button>
        {bCanShare && (
          <button type="button" className="flex-1 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent-text" onClick={() => void share()}>
            Share Solve
          </button>
        )}
        <button
          type="button"
          aria-label="Delete Solve"
          className="rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-holding"
          onClick={() => (settings.bPromptDelete ? setConfirm(true) : void remove())}
        >
          Delete
        </button>
      </div>
      {bConfirm && (
        <div role="alertdialog" aria-label="Delete solve" className={`${S_CARD} flex flex-col gap-2`}>
          <p className="text-sm">Are you sure you want to delete this solve?</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="rounded-lg px-3 py-1.5 font-semibold" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button type="button" className="rounded-lg bg-holding px-3 py-1.5 font-semibold text-white" onClick={() => void remove()}>
              Delete Solve
            </button>
          </div>
        </div>
      )}
      {sStatus && (
        <p role="status" className="text-sm text-muted">
          {sStatus}
        </p>
      )}

      <div className={S_CARD}>
        <h3 className="text-sm font-semibold">SESSION</h3>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate">{session?.name ?? "Unknown session name"}</span>
          {aTargets.length > 0 && (
            <select
              aria-label="Move to"
              className="rounded-md bg-surface px-2 py-1 text-sm"
              value=""
              onChange={(e) => {
                if (e.target.value) void getDataStore().moveSolves([solve.id], e.target.value).then((bOk) => bOk && onClose());
              }}
            >
              <option value="">Move to...</option>
              {aTargets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {aPhases.length > 0 && (
        <div className={S_CARD} data-testid="detail-phases">
          <h3 className="text-sm font-semibold">PHASES</h3>
          <ol className="mt-2 flex flex-col gap-1 font-mono text-sm">
            {aPhases.map((p, i) => (
              <li key={i}>
                {i + 1}: +{p.sSplit} <span className="text-muted">({p.sCumulative})</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <label className={`${S_CARD} flex flex-col gap-2`}>
        <span className="text-sm font-semibold">COMMENT</span>
        <textarea
          aria-label="Comment"
          rows={3}
          maxLength={N_COMMENT_MAX}
          placeholder="Comment something..."
          className="resize-none bg-transparent text-base select-text"
          value={sComment}
          onChange={(e) => setComment(e.target.value)}
          onBlur={() => commitRef.current?.()}
        />
      </label>

      <button type="button" className="self-end rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={onClose}>
        Done
      </button>
    </div>
  );
}
