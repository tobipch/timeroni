"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { JumpMark } from "@/lib/stats/timeGroups";

interface Props {
  aMarks: readonly JumpMark[];
  /** Scroll position of each mark's first group header. */
  aMarkTops: readonly number[];
  /** Index of the mark at the top of the visible list. */
  nCurrent: number;
  onJump: (nTop: number) => void;
}

/** Space per label at the edge; with more marks, only every n-th label is written. */
const N_LABEL_PX = 22;

/**
 * Jump bar at the right edge of the Times list (like the Photos app): months when sorted by date,
 * time ranges when sorted by time. Dragging (or tapping) jumps; a bubble names the mark and its count.
 */
export function Scrubber({ aMarks, aMarkTops, nCurrent, onJump }: Props) {
  const elBar = useRef<HTMLDivElement>(null);
  const [nDrag, setDrag] = useState<number | null>(null);
  const [nBarHeight, setBarHeight] = useState(400);

  useEffect(() => {
    const el = elBar.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setBarHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const markAt = (nClientY: number): number => {
    const el = elBar.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const nFraction = Math.min(0.9999, Math.max(0, (nClientY - rect.top) / rect.height));
    return Math.floor(nFraction * aMarks.length);
  };
  const jumpTo = (nMark: number) => {
    setDrag(nMark);
    onJump(aMarkTops[nMark] ?? 0);
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    jumpTo(markAt(e.clientY));
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (nDrag === null) return;
    const nMark = markAt(e.clientY);
    if (nMark !== nDrag) jumpTo(nMark);
  };
  const end = () => setDrag(null);

  const nStep = Math.max(1, Math.ceil(aMarks.length / Math.max(1, Math.floor(nBarHeight / N_LABEL_PX))));
  const nActive = nDrag ?? nCurrent;
  const dragged = nDrag === null ? null : aMarks[nDrag];

  return (
    <div className="absolute inset-y-0 right-0 z-10 w-8 py-1" data-testid="scrubber">
      <div
        ref={elBar}
        role="slider"
        aria-label="Jump to"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, aMarks.length - 1)}
        aria-valuenow={nActive}
        aria-valuetext={aMarks[nActive]?.sLong ?? ""}
        tabIndex={0}
        className="flex h-full touch-none flex-col justify-between select-none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          const nNext = Math.min(aMarks.length - 1, Math.max(0, nActive + (e.key === "ArrowDown" ? 1 : -1)));
          onJump(aMarkTops[nNext] ?? 0);
        }}
      >
        {aMarks.map((mark, i) =>
          i % nStep === 0 ? (
            <span key={i} className={`text-center text-[10.5px] leading-none font-semibold ${i === nActive ? "text-accent-text" : "text-muted"}`}>
              {mark.sShort}
            </span>
          ) : null,
        )}
      </div>
      {dragged && (
        <div
          className="pointer-events-none absolute right-10 rounded-lg bg-surface px-3 py-2 whitespace-nowrap shadow-lg"
          style={{ top: Math.max(0, ((nDrag ?? 0) + 0.5) * (nBarHeight / aMarks.length) - 20) }}
          data-testid="scrubber-bubble"
        >
          <span className="block text-[15px] font-bold">{dragged.sLong}</span>
          <span className="block text-xs text-muted">
            {dragged.nCount} {dragged.nCount === 1 ? "solve" : "solves"}
          </span>
        </div>
      )}
    </div>
  );
}
