"use client";
import { useEffect, useRef } from "react";
import { generateScramble } from "@/lib/scramble/cubing";
import type { EventId } from "@/lib/scramble/events";

/** Without a scramble from the first player's device after this long, the others make one too (the first to arrive counts). */
const N_BACKUP_MS = 3000;
/** The worker failed or the scramble did not reach the server: the next try. */
const N_RETRY_MS = 4000;

interface Options {
  /** The shared scramble is missing and this device may make it. */
  bNeeded: boolean;
  /** This device is the first in line; the others step in later. */
  bFirst: boolean;
  event: EventId;
  /** Which round (or solve) it is for: a new one starts over. */
  sFor: string;
  /** False when the server did not get it. */
  send: (sScramble: string) => Promise<boolean>;
}

/**
 * Makes the scramble that everybody in a Cube Battle round (or tournament match) solves. Tried again until the
 * room has one: after a short loss of connection a room would else wait for it until somebody reloads.
 */
export function useScrambleForRoom({ bNeeded, bFirst, event, sFor, send }: Options): void {
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    if (!bNeeded) return;
    let bCancelled = false;
    let nTimeout = 0;
    let sMade: string | null = null;
    const attempt = async () => {
      try {
        sMade ??= await generateScramble(event);
        if (!bCancelled) await sendRef.current(sMade);
      } catch (cause: unknown) {
        // The scramble worker failed: another device provides one, or the next try here.
        console.warn("Room scramble failed:", cause);
      }
      // Still needed: a scramble that arrived ends this effect.
      if (!bCancelled) plan(N_RETRY_MS);
    };
    const plan = (nMs: number) => {
      nTimeout = window.setTimeout(() => void attempt(), nMs);
    };
    plan(bFirst ? 0 : N_BACKUP_MS);
    return () => {
      bCancelled = true;
      window.clearTimeout(nTimeout);
    };
  }, [bNeeded, bFirst, event, sFor]);
}
