/**
 * Scramble text that only wraps between moves: a Square-1 move "(1, 0) /" (turn and slash) never splits
 * across two lines (user report). The text itself stays as it is, so selecting and copying it is unchanged.
 */
export function ScrambleText({ sScramble }: { sScramble: string }) {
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
