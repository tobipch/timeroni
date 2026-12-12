import { useMemo } from "react";
import { S_SQUARE1_VIEWBOX, square1Polygons } from "@/lib/scramble/square1Image";

/** Square-1 scramble image (CubeTime / TNoodle style net, lib/scramble/square1Image.ts). */
export function Square1Image({ scramble }: { scramble: string }) {
  const aPolygons = useMemo(() => {
    try {
      return square1Polygons(scramble);
    } catch (error: unknown) {
      // An illegal slash (a scramble typed or imported by hand) has no image; the text still shows.
      console.warn("Square-1 image:", error);
      return null;
    }
  }, [scramble]);
  if (!aPolygons) return <p className="text-xs text-muted">Scramble image unavailable.</p>;
  return (
    <svg viewBox={S_SQUARE1_VIEWBOX} className="h-full w-full" data-testid="scramble-preview" aria-hidden="true">
      {aPolygons.map((p, i) => (
        <polygon key={i} points={p.aPoints.map(([x, y]) => `${x},${y}`).join(" ")} fill={p.sColour} stroke="#000" strokeWidth={3.5} strokeLinejoin="round" />
      ))}
    </svg>
  );
}
