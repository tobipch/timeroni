"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  nCount: number;
  nRowHeight: number;
  renderRow: (nIndex: number) => ReactNode;
  getKey: (nIndex: number) => string;
  nOverscan?: number;
  sLabel: string;
  /** "none" when a row holds several list items itself (grid rows). */
  sRowRole?: "listitem" | "none";
}

/** Fixed-height virtualized list: only the visible rows (plus overscan) are in the DOM. */
export function VirtualList({ nCount, nRowHeight, renderRow, getKey, nOverscan = 8, sLabel, sRowRole = "listitem" }: Props) {
  const elScroller = useRef<HTMLDivElement>(null);
  const [nScrollTop, setScrollTop] = useState(0);
  const [nHeight, setHeight] = useState(600);

  useEffect(() => {
    const el = elScroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const nFirst = Math.max(0, Math.floor(nScrollTop / nRowHeight) - nOverscan);
  const nLast = Math.min(nCount, Math.ceil((nScrollTop + nHeight) / nRowHeight) + nOverscan);
  const aRows: ReactNode[] = [];
  for (let i = nFirst; i < nLast; i++) {
    aRows.push(
      <div key={getKey(i)} role={sRowRole} className="absolute inset-x-0" style={{ top: i * nRowHeight, height: nRowHeight }}>
        {renderRow(i)}
      </div>,
    );
  }

  return (
    <div
      ref={elScroller}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      data-testid="virtual-list"
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div role="list" aria-label={sLabel} className="relative" style={{ height: nCount * nRowHeight }}>
        {aRows}
      </div>
    </div>
  );
}
