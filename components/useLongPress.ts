"use client";
import { useRef } from "react";

const N_LONG_PRESS_MS = 500;
const N_SLOP_PX = 10;

/**
 * Long press (500 ms, or `nMs`, without moving more than 10 px) or right click calls `onLongPress`; the click
 * that ends a long press is swallowed (also its default action, e.g. following a link) so it does not
 * also trigger the normal tap action.
 */
export function useLongPress(onLongPress: () => void, onTap: () => void, nMs = N_LONG_PRESS_MS) {
  const pressRef = useRef<{ nTimer: number; nX: number; nY: number } | null>(null);
  const bFiredRef = useRef(false);
  const cancel = () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.nTimer);
    pressRef.current = null;
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      bFiredRef.current = false;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const nTimer = window.setTimeout(() => {
        pressRef.current = null;
        bFiredRef.current = true;
        onLongPress();
      }, nMs);
      pressRef.current = { nTimer, nX: e.clientX, nY: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const press = pressRef.current;
      if (press && Math.hypot(e.clientX - press.nX, e.clientY - press.nY) > N_SLOP_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      cancel();
      if (!bFiredRef.current) {
        bFiredRef.current = true;
        onLongPress();
      }
    },
    onClick: (e: React.MouseEvent) => {
      if (bFiredRef.current) {
        bFiredRef.current = false;
        e.preventDefault();
        return;
      }
      onTap();
    },
  };
}
