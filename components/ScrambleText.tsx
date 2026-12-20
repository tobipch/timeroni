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
    // A relay: one block per puzzle, its label in front; the moves wrap as usual (a Megaminx part keeps its lines).
    return (
      <span className="inline-block text-left" data-testid="relay-scramble">
        {aRelay.map((part, i) => (
          <span key={i} className="block not-first:mt-1" data-testid="relay-part">
            <span className="mr-1 font-sans text-[0.8em] font-semibold text-muted">{part.sLabel}:</span>{" "}
            {part.sScramble.split("\n").map((sLine, j) => (
              <span key={j} className={j > 0 ? "block" : undefined}>
                <MovesText sScramble={sLine} />
              </span>
            ))}
          </span>
        ))}
      </span>
    );
  }
  if (sScramble.includes("\n")) {
    const nWidest = Math.max(...sScramble.split("\n").map((s) => s.length));
    const sFit = `min(1em, calc(${sWidth} / ${(nWidest * 0.62).toFixed(1)}))`;
    return (
      <span className="inline-block text-left" style={{ fontSize: sFit }} data-testid="scramble-lines">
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
