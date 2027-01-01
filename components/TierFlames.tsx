/** Own flame (no emoji, no SF Symbols): two-colour gradient from the tier's --flame-a / --flame-b. */
export function Flame({ sId }: { sId: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 18" className="h-[15px] w-[13px]">
      <defs>
        <linearGradient id={sId} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" style={{ stopColor: "var(--flame-a)" }} />
          <stop offset="1" style={{ stopColor: "var(--flame-b)" }} />
        </linearGradient>
      </defs>
      <path d="M8 1c1 3 5 5 5 9.5A5 5 0 0 1 3 10.5C3 8 4.5 6.8 5.5 5.5c.2 1.6 1 2.4 2 2.6C7 6 7.2 3.4 8 1z" fill={`url(#${sId})`} />
    </svg>
  );
}

/** Flames of a streak tier (lib/stats/streak.ts), inside a `.streak-t<tier>` pill with the colours of `.streak` or `.flames`: 1-3, then one; diamond sparkles. */
export function TierFlames({ nTier, sIdPrefix }: { nTier: number; sIdPrefix: string }) {
  return (
    <>
      {Array.from({ length: nTier <= 3 ? nTier : 1 }, (_, i) => (
        <Flame key={i} sId={`${sIdPrefix}-${nTier}-${i}`} />
      ))}
      {nTier === 10 && (
        <span aria-hidden="true" className="text-[11px]">
          &#10022;
        </span>
      )}
    </>
  );
}
