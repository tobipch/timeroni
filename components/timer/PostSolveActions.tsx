"use client";
import type { Penalty } from "@/lib/timer/time";

interface Props {
  penalty: Penalty;
  /** Manual entry has no timer phases, so the actions are not tied to the "result" phase. */
  bAlwaysVisible?: boolean;
  onAccept: () => void;
  onPenalty: (penalty: Penalty) => void;
  onDelete: () => void;
  onComment: () => void;
}

const S_BUTTON = "min-w-16 rounded-lg bg-surface-2 px-3 py-2 text-sm font-medium aria-pressed:bg-accent aria-pressed:text-bg";

export function PostSolveActions({ penalty, bAlwaysVisible, onAccept, onPenalty, onDelete, onComment }: Props) {
  return (
    <div className={`${bAlwaysVisible ? "" : "post-solve "}flex flex-wrap justify-center gap-2`} data-testid="post-solve">
      <button type="button" className={S_BUTTON} onClick={onAccept}>
        OK
      </button>
      <button
        type="button"
        className={S_BUTTON}
        aria-pressed={penalty === "plus2"}
        onClick={() => onPenalty(penalty === "plus2" ? "none" : "plus2")}
      >
        +2
      </button>
      <button
        type="button"
        className={S_BUTTON}
        aria-pressed={penalty === "dnf"}
        onClick={() => onPenalty(penalty === "dnf" ? "none" : "dnf")}
      >
        DNF
      </button>
      <button type="button" className={S_BUTTON} onClick={onDelete}>
        Delete
      </button>
      <button type="button" className={S_BUTTON} onClick={onComment}>
        Comment
      </button>
    </div>
  );
}
