/**
 * Scramble text that only wraps between moves (user reports): a Square-1 move "(1, 0) /" never splits
 * across two lines, and a scramble with line breaks (WCA Megaminx: 7 lines "R++ D-- ... U'") shows each
 * line whole, ending at its U / U', with the text made smaller where a line would not fit (43 characters,
 * about 0.6 em each in the mono font). The text itself stays as it is, so selecting and copying it is
 * unchanged.
 */
export function ScrambleText({ sScramble, sWidth = "(min(100vw, 48rem) - 3rem)" }: { sScramble: string; /** CSS width the lines must fit (default: the page). */ sWidth?: string }) {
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
