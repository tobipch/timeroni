"use client";
import { useCallback, useEffect, useRef } from "react";
import { preparedScramble } from "@/lib/scramble/cubing";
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
  /** The next scramble is searched while this one is solved (the player takes part). */
  bPrepare: boolean;
  /** Whether everybody has seen this scramble already (it is the open one or an older one). */
  isUsed: (sScramble: string) => boolean;
  /** False when the server did not get it. */
  send: (sScramble: string) => Promise<boolean>;
}

interface Prepared {
  event: EventId;
  promise: Promise<string>;
  sScramble: string | null;
}

/**
 * Makes the scramble that everybody in a Cube Battle round (or tournament match) solves. Tried again until the
 * room has one: after a short loss of connection a room would else wait for it until somebody reloads.
 * Returns the scramble this device has ready for the next round: a player sends it along with the own time, and
 * whoever finishes the round opens the next one with it at once.
 */
export function useScrambleForRoom({ bNeeded, bFirst, event, sFor, bPrepare, isUsed, send }: Options): () => { event: EventId; scramble: string } | undefined {
  const sendRef = useRef(send);
  const isUsedRef = useRef(isUsed);
  useEffect(() => {
    sendRef.current = send;
    isUsedRef.current = isUsed;
  });
  const preparedRef = useRef<Prepared | null>(null);
  /** Only one that nobody has seen, for the event the room is in. */
  const ready = useCallback((): Prepared | null => {
    const prepared = preparedRef.current;
    if (prepared && (prepared.event !== event || (prepared.sScramble !== null && isUsedRef.current(prepared.sScramble)))) preparedRef.current = null;
    return preparedRef.current;
  }, [event]);

  useEffect(() => {
    if (!bPrepare || bNeeded || ready()) return;
    const prepared: Prepared = { event, promise: preparedScramble(event), sScramble: null };
    preparedRef.current = prepared;
    prepared.promise.then(
      (sScramble) => {
        prepared.sScramble = sScramble;
      },
      (cause: unknown) => {
        // Only a head start: the round then gets its scramble as before.
        console.warn("Next room scramble failed:", cause);
        if (preparedRef.current === prepared) preparedRef.current = null;
      },
    );
  }, [bPrepare, bNeeded, event, sFor, ready]);

  useEffect(() => {
    if (!bNeeded) return;
    let bCancelled = false;
    let nTimeout = 0;
    let sMade: string | null = null;
    const attempt = async () => {
      try {
        if (sMade === null) {
          const prepared = ready();
          preparedRef.current = null;
          sMade = await (prepared?.promise ?? preparedScramble(event));
        }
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
  }, [bNeeded, bFirst, event, sFor, ready]);

  return useCallback(() => {
    const sScramble = ready()?.sScramble;
    return sScramble ? { event, scramble: sScramble } : undefined;
  }, [ready, event]);
}
