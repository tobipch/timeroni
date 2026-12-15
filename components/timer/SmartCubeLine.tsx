"use client";
import { resetSmartCube } from "@/lib/platform/smartCube";
import type { TrackView } from "@/lib/smartcube/tracker";

/** The scramble while a smart cube follows it: done turns faded, the next ones in the accent colour. */
export function TrackedScramble({ view }: { view: TrackView }) {
  const nFirstNext = view.aTokens.findIndex((t) => t.status === "next");
  return (
    <span data-testid="tracked-scramble">
      {view.aTokens.map((token, i) => {
        const sSpace = i > 0 ? " " : "";
        if (token.status === "done") {
          return (
            <span key={i} className="opacity-35" data-status="done">
              {sSpace}
              {token.s}
            </span>
          );
        }
        if (token.status === "next") {
          // A started group shows only what is left of it (e.g. "R" after R' of an R2).
          if (view.sRest !== null) {
            if (i !== nFirstNext) return null;
            return (
              <span key={i} className="font-bold text-accent-text" data-status="next">
                {sSpace}
                {view.sRest}
              </span>
            );
          }
          return (
            <span key={i} className="font-bold text-accent-text" data-status="next">
              {sSpace}
              {token.s}
            </span>
          );
        }
        return (
          <span key={i} data-status="todo">
            {sSpace}
            {token.s}
          </span>
        );
      })}
    </span>
  );
}

/** One line below the scramble: what the smart cube needs next. */
export function SmartCubeLine({ view, mode }: { view: TrackView; mode: "timed" | "bld" }) {
  let content: React.ReactNode = null;
  if (view.phase === "unsynced" || view.phase === "unsolved") {
    content = (
      <>
        <span>{view.phase === "unsynced" ? "Solve the cube to start." : "Solve the cube, then scramble."}</span>
        <button type="button" className="ml-2 text-accent-text underline" onClick={resetSmartCube}>
          It is solved
        </button>
      </>
    );
  } else if (view.phase === "scrambling" && view.sUndo) {
    content = (
      <span className="text-warn-12">
        Undo: <span className="font-mono font-bold">{view.sUndo}</span>
      </span>
    );
  } else if (view.phase === "scrambled") {
    content = <span className="text-accent-text">{mode === "timed" ? "Scrambled. Your first turn starts the timer." : "Scrambled. Start the timer on the screen."}</span>;
  }
  if (!content) return null;
  return (
    <p className="mt-1 px-4 text-center text-sm text-muted" data-testid="smart-cube-line" role="status">
      {content}
    </p>
  );
}
