"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Modal } from "@/components/Modal";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { N_COMMENT_MAX } from "@/components/timer/CommentDialog";
import { getDataStore } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import { getEvent } from "@/lib/scramble/events";
import { usePrecision } from "@/lib/settings/settings";
import { formatMs, formatResult, type Penalty } from "@/lib/timer/time";

interface Props {
  solve: Solve | null;
  onClose: () => void;
  onDeleted: (sId: string) => void;
}

const S_BUTTON = "rounded-lg bg-surface-2 px-3 py-2 text-sm aria-pressed:bg-accent aria-pressed:text-white";

export function SolveDetail({ solve, onClose, onDeleted }: Props) {
  // Pending comment edit; saved however the dialog is closed (button, Escape, backdrop).
  const commitRef = useRef<(() => void) | null>(null);
  const close = () => {
    commitRef.current?.();
    onClose();
  };
  return (
    <Modal sTitle="Solve" bOpen={solve !== null} onClose={close}>
      {solve && <DetailBody key={solve.id} solve={solve} commitRef={commitRef} onClose={close} onDeleted={onDeleted} />}
    </Modal>
  );
}

interface BodyProps extends Omit<Props, "solve"> {
  solve: Solve;
  commitRef: RefObject<(() => void) | null>;
}

function DetailBody({ solve, commitRef, onClose, onDeleted }: BodyProps) {
  const nDp = usePrecision();
  const [sComment, setComment] = useState(solve.comment ?? "");
  const [sCopyState, setCopyState] = useState<string | null>(null);
  const event = getEvent(solve.event);
  useEffect(() => {
    commitRef.current = () => {
      if (sComment.trim() !== (solve.comment ?? "")) void getDataStore().setComment(solve.id, sComment);
    };
    return () => {
      commitRef.current = null;
    };
  }, [commitRef, sComment, solve.comment, solve.id]);

  const togglePenalty = (penalty: Penalty) => void getDataStore().setPenalty(solve.id, solve.penalty === penalty ? "none" : penalty);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${formatResult(solve.timeMs, solve.penalty, nDp)}   ${solve.scramble}`);
      setCopyState("Copied.");
    } catch (error: unknown) {
      setCopyState(`Copy failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <div className="flex flex-col gap-3" data-testid="solve-detail">
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-4xl font-semibold tabular-nums">{formatResult(solve.timeMs, solve.penalty, nDp)}</span>
        <span className="text-sm text-muted">
          {event.name} &middot; {new Date(solve.createdAt).toLocaleString()}
        </span>
      </div>
      {solve.phasesMs && solve.phasesMs.length > 1 && (
        <p className="font-mono text-sm text-muted">
          {solve.phasesMs.map((n, i) => `P${i + 1} ${formatMs(n - (solve.phasesMs?.[i - 1] ?? 0), nDp)}`).join("  ")}
        </p>
      )}
      <p className="font-mono text-sm break-words select-text">{solve.scramble || "(no scramble)"}</p>
      {solve.scramble && (
        <ErrorBoundary name="Scramble image" bCompact>
          <ScramblePreview puzzle={event.puzzle} scramble={solve.scramble} />
        </ErrorBoundary>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={S_BUTTON} aria-pressed={solve.penalty === "plus2"} onClick={() => togglePenalty("plus2")}>
          +2
        </button>
        <button type="button" className={S_BUTTON} aria-pressed={solve.penalty === "dnf"} onClick={() => togglePenalty("dnf")}>
          DNF
        </button>
        <button type="button" className={S_BUTTON} onClick={() => void copy()}>
          Copy
        </button>
        <button
          type="button"
          className={`${S_BUTTON} text-holding`}
          onClick={() =>
            void getDataStore().deleteSolves([solve.id]).then((bOk) => {
              if (bOk) {
                commitRef.current = null;
                onDeleted(solve.id);
                onClose();
              }
            })
          }
        >
          Delete
        </button>
      </div>
      {sCopyState && <p className="text-sm text-muted">{sCopyState}</p>}
      <label className="flex flex-col gap-1 text-sm">
        Comment
        <textarea
          rows={3}
          maxLength={N_COMMENT_MAX}
          className="resize-none rounded-lg bg-surface-2 p-3 text-base select-text"
          value={sComment}
          onChange={(e) => setComment(e.target.value)}
          onBlur={() => commitRef.current?.()}
        />
      </label>
      <div className="flex justify-end">
        <button type="button" className="rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
