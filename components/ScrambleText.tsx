import { parseRelay } from "@/lib/scramble/relay";

/**
 * Scramble text that only wraps between moves (user reports): a Square-1 move "(1, 0) /" never splits
 * across two lines, and a scramble with line breaks (WCA Megaminx: 7 lines "R++ D-- ... U'") shows each
 * line whole, ending at its U / U', with the text made smaller where a line would not fit (43 characters,
 * about 0.6 em each in the mono font). The text itself stays as it is, so selecting and copying it is
 * unchanged.
 */
export function ScrambleText({ sScramble, sWidth = "(min(100vw, 48rem) - 3rem)" }: { sScramble: string; /** CSS width the lines must fit (default: the page). */ sWidth?: string }) {
  const aRelay = parseRelay(sScramble);
  if (aRelay) {
    // A relay (Time Detail, tools): the puzzle's label on its own line, then its scramble set as that puzzle's
    // own (Megaminx lines whole, Square-1 moves together).
    return (
      <span className="block text-left" data-testid="relay-scramble">
        {aRelay.map((part, i) => (
          <span key={i} className="block not-first:mt-2" data-testid="relay-part">
            <span className="block font-sans text-[0.7em] font-semibold text-muted" data-testid="relay-label">
              {part.sLabel}
            </span>
            <span className="block">
              <ScrambleText sScramble={part.sScramble} sWidth={sWidth} />
            </span>
          </span>
        ))}
      </span>
    );
  }
  if (sScramble.includes("\n")) {
    const nWidest = Math.max(...sScramble.split("\n").map((s) => s.length));
    const sFit = `min(1em, calc(${sWidth} / ${(nWidest * 0.62).toFixed(1)}))`;
    return (
      <span className="scramble-lines inline-block text-left" style={{ fontSize: sFit }} data-testid="scramble-lines">
        {sScramble.split("\n").map((s, i) => (
          <span key={i} className="block whitespace-nowrap">
            {s}
          </span>
        ))}
      </span>
    );
  }
  return <MovesText sScramble={sScramble} />;
}

/** One line of moves; a Square-1 move "(a, b) /" stays together. */
function MovesText({ sScramble }: { sScramble: string }) {
  if (!sScramble.includes("(")) return <>{sScramble}</>;
  const aParts = sScramble.split(/(\([^)]*\)\s*\/?)/);
  return (
    <>
      {aParts.map((s, i) =>
        i % 2 === 1 ? (
          <span key={i} className="whitespace-nowrap">
            {s}
          </span>
        ) : (
          s
        ),
      )}
    </>
  );
}
