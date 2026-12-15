"use client";
import { useEffect, useRef, useState } from "react";
import type { TwistyPlayer } from "cubing/twisty";
import { loadTwisty } from "@/lib/scramble/cubing";
import { Square1Image } from "@/components/timer/Square1Image";
import { ClockImage } from "@/components/timer/ClockImage";

interface Props {
  puzzle: string;
  scramble: string;
}

/** Small 2D scramble image: Square-1 and Clock drawn by us (CubeTime style), the rest by cubing.js. */
export function ScramblePreview({ puzzle, scramble }: Props) {
  if (puzzle === "square1") return <Square1Image scramble={scramble} />;
  if (puzzle === "clock") return <ClockImage scramble={scramble} />;
  return <CubingPreview puzzle={puzzle} scramble={scramble} />;
}

/** cubing.js's 2D image, loaded lazily, outside the initial bundle. */
function CubingPreview({ puzzle, scramble }: Props) {
  const elContainer = useRef<HTMLDivElement>(null);
  const playerRef = useRef<TwistyPlayer | null>(null);
  const [sError, setError] = useState<string | null>(null);

  useEffect(() => {
    let bCancelled = false;
    loadTwisty().then(
      ({ TwistyPlayer: Player }) => {
        const el = elContainer.current;
        if (bCancelled || !el) return;
        let player = playerRef.current;
        if (!player) {
          player = new Player({ visualization: "2D", controlPanel: "none", background: "none" });
          player.style.width = "100%";
          player.style.height = "100%";
          el.append(player);
          playerRef.current = player;
        }
        // Puzzle ids come from our own event table, which matches cubing.js.
        player.puzzle = puzzle as typeof player.puzzle;
        player.alg = scramble;
        setError(null);
      },
      (error: unknown) => {
        if (!bCancelled) setError(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      bCancelled = true;
    };
  }, [puzzle, scramble]);

  useEffect(
    () => () => {
      playerRef.current?.remove();
      playerRef.current = null;
    },
    [],
  );

  if (sError) return <p className="text-xs text-muted">Scramble image unavailable.</p>;
  return <div ref={elContainer} data-testid="scramble-preview" className="h-full w-full" aria-hidden="true" />;
}
