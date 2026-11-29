"use client";
import type { Penalty } from "@/lib/timer/time";

interface Props {
  penalty: Penalty;
  onPenalty: (penalty: Penalty) => void;
  onClose: () => void;
  onDelete: () => void;
  onComment: () => void;
}

const S_BUTTON = "min-w-14 rounded-xl bg-surface px-3 py-2 text-sm font-semibold";

/** Bar for the last solve (swipe down to show): OK = no penalty, +2, DNF, delete, comment. */
export function PostSolveActions({ penalty, onPenalty, onClose, onDelete, onComment }: Props) {
  return (
    <div className="hide-when-active flex flex-wrap justify-center gap-2" data-testid="post-solve">
      <button
        type="button"
        aria-pressed={penalty === "none"}
        className={`${S_BUTTON} text-ready aria-pressed:bg-ready aria-pressed:text-white`}
        onClick={() => {
          onPenalty("none");
          onClose();
        }}
      >
        OK
      </button>
      <button
        type="button"
        aria-pressed={penalty === "plus2"}
        className={`${S_BUTTON} text-warn-12 aria-pressed:bg-warn-12 aria-pressed:text-white`}
        onClick={() => onPenalty(penalty === "plus2" ? "none" : "plus2")}
      >
        +2
      </button>
      <button
        type="button"
        aria-pressed={penalty === "dnf"}
        className={`${S_BUTTON} text-holding aria-pressed:bg-holding aria-pressed:text-white`}
        onClick={() => onPenalty(penalty === "dnf" ? "none" : "dnf")}
      >
        DNF
      </button>
      <button type="button" className={`${S_BUTTON} text-muted`} onClick={onDelete}>
        Delete
      </button>
      <button type="button" className={`${S_BUTTON} text-muted`} onClick={onComment}>
        Comment
      </button>
    </div>
  );
}
