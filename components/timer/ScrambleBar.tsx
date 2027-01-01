"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useLayoutEffect, useRef, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Modal } from "@/components/Modal";
import { HistoryIcon } from "@/components/Icons";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { RelayScrambles } from "@/components/timer/RelayScrambles";
import { parseRelay, type RelayPart } from "@/lib/scramble/relay";
import type { ScrambleSlot } from "@/lib/scramble/scrambleQueue";
import { classifySwipe } from "@/lib/timer/gesture";
import type { TrackView } from "@/lib/smartcube/tracker";
import { TrackedScramble } from "./SmartCubeLine";

/** An older scramble shown instead of the current one (swiped back on the scramble). */
interface ScrambleHistoryView {
  sScramble: string;
  /** "Last", "2 ago", ... */
  sLabel: string;
  /** Result of the solve that used it. */
  sTime: string;
  /** 1 = the last solve's scramble. */
  nBack: number;
  /** Scrambles that can be shown, including the current one. */
  nCount: number;
}

interface Props {
  slot: ScrambleSlot;
  puzzle: string;
  nFontSize: number;
  bLocked: boolean;
  /** null = it cannot be locked now (a race). */
  onLockChange: ((bLocked: boolean) => void) | null;
  onRetry: () => void;
  history: ScrambleHistoryView | null;
  /** +1 = one scramble further back (swipe left), -1 = towards the current one, then a new one (swipe right). */
  onHistoryStep: (nDelta: number) => void;
  nGestureDistance: number;
  /** A smart cube follows this scramble: progress is shown in the text. */
  track?: TrackView | null;
}

const N_LONG_PRESS_MS = 500;

/** The relay's stand-in on the timer: how many scrambles, the puzzles in order. */
function RelayChip({ aParts }: { aParts: readonly RelayPart[] }) {
  return (
    <span className="flex flex-col items-center gap-1 font-sans" data-testid="relay-chip">
      <span className="rounded-xl bg-surface px-3 py-2 text-sm font-semibold">{aParts.length} scrambles &middot; tap to show</span>
      <span className="text-xs text-muted">{aParts.map((p) => p.sLabel).join(" \u00b7 ")}</span>
    </span>
  );
}
const N_MIN_FIT_PX = 12;
const N_LONG_PRESS_SLOP_PX = 10;
const S_SHEET_BUTTON = "flex h-9 w-9 items-center justify-center rounded-md bg-surface-2 text-xl font-semibold";

/**
 * Scramble text as in CubeTime: tap opens the "Scramble" sheet (text size, drawing, Done); a long
 * press (or right click) offers "Copy Scramble" and "Lock Scramble" / "Unlock Scramble".
 * A horizontal swipe pages through the scrambles of the last solves (user request); an older one is
 * shown in a chip with its label, the solve's result and position dots.
 */
export function ScrambleBar({ slot, puzzle, nFontSize, bLocked, onLockChange, onRetry, history, onHistoryStep, nGestureDistance, track = null }: Props) {
  const [bSheet, setSheet] = useState(false);
  const [bMenu, setMenu] = useState(false);
  const [sCopyError, setCopyError] = useState<string | null>(null);
  const [nSheetSize, setSheetSize] = useState<number | null>(null);
  const pressRef = useRef<{ nTimer: number; nX: number; nY: number } | null>(null);
  const bLongPressRef = useRef(false);
  const swipeRef = useRef<{ nId: number; nX: number; nY: number } | null>(null);
  const bSwipedRef = useRef(false);
  const elButtonRef = useRef<HTMLButtonElement>(null);
  const bHistory = history !== null;
  const sFitText = history ? history.sScramble : slot.status === "ready" ? slot.scramble : "";

  // On the timer the scramble has the room between header and time only: a long one (6x6, 7x7, Megaminx on a
  // small phone) was cut off at the top and bottom. It now gets a smaller font until it fits (12 px at least;
  // the rest is in the sheet a tap opens).
  useLayoutEffect(() => {
    const elButton = elButtonRef.current;
    const elArea = elButton?.closest<HTMLElement>("[data-testid=scramble-area]");
    if (!elButton || !elArea) return;
    const fit = () => {
      let nSize = nFontSize;
      elButton.style.fontSize = `${nSize}px`;
      const bOver = () => elButton.scrollHeight > elButton.clientHeight + 1 || elArea.scrollHeight > elArea.clientHeight + 1;
      while (nSize > N_MIN_FIT_PX && bOver()) {
        nSize--;
        elButton.style.fontSize = `${nSize}px`;
      }
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(elArea);
    return () => observer.disconnect();
  }, [nFontSize, sFitText, bHistory]);

  if (slot.status === "error" && !history) {
    return (
      <div role="alert" className="flex items-center justify-center gap-3 px-4 text-center text-sm text-warn-12">
        <span>Could not generate a scramble ({slot.message}).</span>
        <button type="button" className="rounded-md bg-surface-2 px-3 py-1 text-fg" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const sScramble = history ? history.sScramble : slot.status === "ready" ? slot.scramble : null;
  const sText = sScramble ?? "Generating scramble...";
  // A relay (up to 12 puzzles) never fits here: a button as for MultiBLD, the scrambles in the sheet.
  const aRelay = sScramble && puzzle === "relay" ? parseRelay(sScramble) : null;
  const nSize = nSheetSize ?? Math.round(nFontSize * 1.3);

  const cancelPress = () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.nTimer);
    pressRef.current = null;
  };
  const openMenu = () => {
    setCopyError(null);
    setMenu(true);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sScramble ?? "");
      setMenu(false);
    } catch (error: unknown) {
      setCopyError(`Copy failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const button = (
    <button
      type="button"
      ref={elButtonRef}
      data-testid="scramble"
      aria-haspopup="dialog"
      className="mx-auto block max-h-[30vh] w-fit max-w-3xl overflow-hidden px-4 text-center font-mono leading-snug break-words [-webkit-touch-callout:none]"
      style={{ fontSize: `${nFontSize}px` }}
      onPointerDown={(e) => {
        bLongPressRef.current = false;
        if (!sScramble || (e.pointerType === "mouse" && e.button !== 0)) return;
        const nTimer = window.setTimeout(() => {
          pressRef.current = null;
          bLongPressRef.current = true;
          openMenu();
        }, N_LONG_PRESS_MS);
        pressRef.current = { nTimer, nX: e.clientX, nY: e.clientY };
      }}
      onPointerMove={(e) => {
        const press = pressRef.current;
        if (press && Math.hypot(e.clientX - press.nX, e.clientY - press.nY) > N_LONG_PRESS_SLOP_PX) cancelPress();
      }}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onPointerLeave={cancelPress}
      onContextMenu={(e) => {
        e.preventDefault();
        cancelPress();
        if (sScramble && !bLongPressRef.current) openMenu();
      }}
      onClick={() => {
        // The click that ends a long press or a swipe must not also open the sheet.
        if (bLongPressRef.current || bSwipedRef.current) return;
        setSheet(true);
      }}
    >
      <span className={sScramble ? undefined : "text-muted"}>
        {aRelay ? (
          <RelayChip aParts={aRelay} />
        ) : track && sScramble && track.aTokens.length > 0 ? (
          <TrackedScramble view={track} />
        ) : (
          <ScrambleText sScramble={sText} />
        )}
      </span>
    </button>
  );

  return (
    <>
      <div
        data-testid="scramble-swipe"
        // Vertical pans stay with the browser; horizontal moves are the history swipe.
        className="touch-pan-y"
        onPointerDown={(e) => {
          bSwipedRef.current = false;
          if (e.pointerType === "mouse" && e.button !== 0) return;
          swipeRef.current = { nId: e.pointerId, nX: e.clientX, nY: e.clientY };
        }}
        onPointerUp={(e) => {
          const start = swipeRef.current;
          swipeRef.current = null;
          if (!start || start.nId !== e.pointerId) return;
          const direction = classifySwipe(e.clientX - start.nX, e.clientY - start.nY, nGestureDistance);
          if (direction !== "left" && direction !== "right") return;
          bSwipedRef.current = true;
          onHistoryStep(direction === "left" ? 1 : -1);
        }}
        onPointerCancel={() => {
          swipeRef.current = null;
        }}
      >
        {history ? (
          <div data-testid="scramble-history" className="mx-4 rounded-2xl bg-surface px-3 pt-2 pb-2.5">
            <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[11px] font-semibold">
              <span data-testid="scramble-history-label" className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-white">
                <HistoryIcon />
                {history.sLabel}
              </span>
              <span data-testid="scramble-history-time" className="text-muted">
                {history.sTime}
              </span>
            </div>
            {button}
            <div className="mt-2 flex justify-center gap-[5px]" aria-hidden="true">
              {Array.from({ length: history.nCount }, (_, i) => (
                <i key={i} className={`block h-1.5 rounded-full ${i === history.nCount - 1 - history.nBack ? "w-3.5 bg-fg" : "w-1.5 bg-muted opacity-40"}`} />
              ))}
            </div>
          </div>
        ) : (
          button
        )}
      </div>

      <Modal sTitle="Scramble" bOpen={bSheet} onClose={() => setSheet(false)}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-end gap-2">
            <button type="button" aria-label="Smaller text" className={S_SHEET_BUTTON} onClick={() => setSheetSize(Math.max(12, nSize - 2))}>
              -
            </button>
            <button type="button" aria-label="Larger text" className={S_SHEET_BUTTON} onClick={() => setSheetSize(Math.min(48, nSize + 2))}>
              +
            </button>
          </div>
          {aRelay ? (
            // Up to 12 puzzles: smaller text than a single scramble by default (the - / + buttons still apply).
            bSheet && <RelayScrambles aParts={aRelay} nSize={nSheetSize ?? Math.round(nFontSize * 0.8)} />
          ) : (
            <>
              <p className="text-center font-mono leading-relaxed break-words select-text" style={{ fontSize: `${nSize}px` }} data-testid="scramble-sheet-text">
                <ScrambleText sScramble={sText} />
              </p>
              <div className="mx-auto h-48 w-full max-w-sm">
                {sScramble && bSheet && (
                  <ErrorBoundary name="Scramble image" bCompact>
                    <ScramblePreview puzzle={puzzle} scramble={sScramble} />
                  </ErrorBoundary>
                )}
              </div>
            </>
          )}
          <button type="button" className="self-end rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={() => setSheet(false)}>
            Done
          </button>
        </div>
      </Modal>

      <Modal sTitle="Scramble options" bOpen={bMenu} onClose={() => setMenu(false)}>
        <div className="flex flex-col divide-y divide-surface-2">
          <button type="button" className="py-3 text-left" onClick={() => void copy()}>
            Copy Scramble
          </button>
          {!history && onLockChange && (
            <button
              type="button"
              className="py-3 text-left"
              onClick={() => {
                onLockChange(!bLocked);
                setMenu(false);
              }}
            >
              {bLocked ? "Unlock Scramble" : "Lock Scramble"}
            </button>
          )}
          {sCopyError && (
            <p role="alert" className="py-2 text-sm text-holding">
              {sCopyError}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
