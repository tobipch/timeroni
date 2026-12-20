import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ScrambleText } from "@/components/ScrambleText";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { getEvent } from "@/lib/scramble/events";
import type { RelayPart } from "@/lib/scramble/relay";

/**
 * A relay's scrambles in the Scramble sheet (user request: behind a button as for MultiBLD, easy to read):
 * one card per puzzle with its label, its scramble set as that puzzle's own (Megaminx lines whole,
 * Square-1 moves never split) and its image.
 */
export function RelayScrambles({ aParts, nSize }: { aParts: readonly RelayPart[]; nSize: number }) {
  return (
    <ol className="flex flex-col gap-2" data-testid="relay-scramble-list">
      {aParts.map((part, i) => (
        <li key={i} className="rounded-xl bg-surface-2 p-3" data-testid="relay-card">
          <h3 className="mb-1 text-xs font-semibold text-muted" data-testid="relay-card-label">
            {i + 1}. {part.sLabel}
          </h3>
          <p className="font-mono leading-relaxed break-words select-text" style={{ fontSize: `${nSize}px` }}>
            {/* The card's text width: the sheet (min(92vw, 28rem)) less its and the card's padding. */}
            <ScrambleText sScramble={part.sScramble} sWidth="(min(92vw, 28rem) - 4.5rem)" />
          </p>
          <div className="mx-auto mt-2 h-28 w-full max-w-[14rem]">
            <ErrorBoundary name="Scramble image" bCompact>
              <ScramblePreview puzzle={getEvent(part.event).puzzle} scramble={part.sScramble} />
            </ErrorBoundary>
          </div>
        </li>
      ))}
    </ol>
  );
}
