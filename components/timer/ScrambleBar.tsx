"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useRef, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Modal } from "@/components/Modal";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import type { ScrambleSlot } from "@/lib/scramble/scrambleQueue";

interface Props {
  slot: ScrambleSlot;
  puzzle: string;
  nFontSize: number;
  bLocked: boolean;
  onLockChange: (bLocked: boolean) => void;
  onRetry: () => void;
}

const N_LONG_PRESS_MS = 500;
const N_LONG_PRESS_SLOP_PX = 10;
const S_SHEET_BUTTON = "flex h-9 w-9 items-center justify-center rounded-md bg-surface-2 text-xl font-semibold";

/**
 * Scramble text as in CubeTime: tap opens the "Scramble" sheet (text size, drawing, Done); a long
 * press (or right click) offers "Copy Scramble" and "Lock Scramble" / "Unlock Scramble".
 */
export function ScrambleBar({ slot, puzzle, nFontSize, bLocked, onLockChange, onRetry }: Props) {
  const [bSheet, setSheet] = useState(false);
  const [bMenu, setMenu] = useState(false);
  const [sCopyError, setCopyError] = useState<string | null>(null);
  const [nSheetSize, setSheetSize] = useState<number | null>(null);
  const pressRef = useRef<{ nTimer: number; nX: number; nY: number } | null>(null);
  const bLongPressRef = useRef(false);

  if (slot.status === "error") {
    return (
      <div role="alert" className="flex items-center justify-center gap-3 px-4 text-center text-sm text-warn-12">
        <span>Could not generate a scramble ({slot.message}).</span>
        <button type="button" className="rounded-md bg-surface-2 px-3 py-1 text-fg" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const sScramble = slot.status === "ready" ? slot.scramble : null;
  const sText = sScramble ?? "Generating scramble...";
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

  return (
    <>
      <button
        type="button"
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
          // The click that ends a long press must not also open the sheet.
          if (bLongPressRef.current) return;
          setSheet(true);
        }}
      >
        <span className={sScramble ? undefined : "text-muted"}>
          <ScrambleText sScramble={sText} />
        </span>
      </button>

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
