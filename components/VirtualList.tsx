"use client";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

interface Props {
  nCount: number;
  /** Fixed row height, or the top of every row plus the total height at the end (length nCount + 1). */
  nRowHeight: number | readonly number[];
  renderRow: (nIndex: number) => ReactNode;
  getKey: (nIndex: number) => string;
  nOverscan?: number;
  sLabel: string;
  /** "none" when a row holds several list items itself (grid rows). */
  sRowRole?: "listitem" | "none";
  /** The scrolling element, for callers that scroll it themselves (Times scrubber). */
  scrollerRef?: RefObject<HTMLDivElement | null>;
  onScrollTop?: (nScrollTop: number) => void;
}

/** First index whose row ends below `nY` (binary search over the row tops). */
function rowAt(aTops: readonly number[], nY: number): number {
  let nLow = 0;
  let nHigh = aTops.length - 2;
  while (nLow < nHigh) {
    const nMid = (nLow + nHigh + 1) >> 1;
    if ((aTops[nMid] ?? 0) <= nY) nLow = nMid;
    else nHigh = nMid - 1;
  }
  return Math.max(0, nLow);
}

/** Virtualized list: only the visible rows (plus overscan) are in the DOM. */
export function VirtualList({ nCount, nRowHeight, renderRow, getKey, nOverscan = 8, sLabel, sRowRole = "listitem", scrollerRef, onScrollTop }: Props) {
  const ownRef = useRef<HTMLDivElement>(null);
  const elRef = scrollerRef ?? ownRef;
  const [nScrollTop, setScrollTop] = useState(0);
  const [nHeight, setHeight] = useState(600);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [elRef]);

  const top = (i: number) => (typeof nRowHeight === "number" ? i * nRowHeight : (nRowHeight[i] ?? 0));
  const nTotal = top(nCount);
  const first = (nY: number) => (typeof nRowHeight === "number" ? Math.floor(nY / nRowHeight) : rowAt(nRowHeight, nY));
  const nFirst = Math.max(0, first(nScrollTop) - nOverscan);
  const nLast = Math.min(nCount, first(nScrollTop + nHeight) + 1 + nOverscan);
  const aRows: ReactNode[] = [];
  for (let i = nFirst; i < nLast; i++) {
    aRows.push(
      <div key={getKey(i)} role={sRowRole} className="absolute inset-x-0" style={{ top: top(i), height: top(i + 1) - top(i) }}>
        {renderRow(i)}
      </div>,
    );
  }

  return (
    <div
      ref={elRef}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      data-testid="virtual-list"
      onScroll={(e) => {
        setScrollTop(e.currentTarget.scrollTop);
        onScrollTop?.(e.currentTarget.scrollTop);
      }}
    >
      <div role="list" aria-label={sLabel} className="relative" style={{ height: nTotal }}>
        {aRows}
      </div>
    </div>
  );
}
