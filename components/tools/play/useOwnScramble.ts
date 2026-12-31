"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { preparedScramble } from "@/lib/scramble/cubing";
import type { EventId } from "@/lib/scramble/events";

const N_RETRY_MS = 4000;

/** The own scrambles in a Playground: one after the other, the next one is searched while this one is solved. */
export function useOwnScramble(event: EventId | null): { sScramble: string | null; next: () => void } {
  const [shown, setShown] = useState<{ event: EventId; sScramble: string } | null>(null);
  const nextRef = useRef<{ event: EventId; promise: Promise<string> } | null>(null);
  const loadRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!event) return;
    let bCancelled = false;
    let nTimeout = 0;
    const load = async () => {
      const prepared = nextRef.current;
      nextRef.current = null;
      try {
        const sScramble = await (prepared?.event === event ? prepared.promise : preparedScramble(event));
        if (bCancelled) return;
        setShown({ event, sScramble });
        const promise = preparedScramble(event);
        // Handled when it is needed (load), not before.
        promise.catch(() => undefined);
        nextRef.current = { event, promise };
      } catch (cause: unknown) {
        console.warn("Playground scramble failed:", cause);
        if (!bCancelled) nTimeout = window.setTimeout(() => void load(), N_RETRY_MS);
      }
    };
    loadRef.current = () => void load();
    void load();
    return () => {
      bCancelled = true;
      window.clearTimeout(nTimeout);
    };
  }, [event]);

  const next = useCallback(() => {
    setShown(null);
    loadRef.current();
  }, []);
  return { sScramble: shown?.event === event ? shown.sScramble : null, next };
}
