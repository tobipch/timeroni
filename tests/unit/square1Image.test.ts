import { describe, expect, it } from "vitest";
import { square1Polygons, type Square1Polygon } from "@/lib/scramble/square1Image";

const [YELLOW, WHITE, RED, GREEN, ORANGE, BLUE] = ["#ffff00", "#ffffff", "#ff0000", "#00ff00", "#ff8000", "#0000ff"];
const centre = (p: Square1Polygon) => [p.aPoints.reduce((n, [x]) => n + x, 0) / p.aPoints.length, p.aPoints.reduce((n, [, y]) => n + y, 0) / p.aPoints.length] as const;
/** Colour of the polygon whose centre is nearest to (x, y). */
function colourAt(a: readonly Square1Polygon[], x: number, y: number): string {
  let best = a[0] as Square1Polygon;
  for (const p of a) {
    const [cx, cy] = centre(p);
    const [bx, by] = centre(best);
    if (Math.hypot(cx - x, cy - y) < Math.hypot(bx - x, by - y)) best = p;
  }
  return best.sColour;
}

describe("Square-1 image", () => {
  it("solved: 2 middle parts, 8 corners (face + 2 stickers), 8 edges (face + 1 sticker) in TNoodle's colours", () => {
    const a = square1Polygons("");
    expect(a).toHaveLength(2 + 8 * 3 + 8 * 2);
    expect(a.slice(0, 2).map((p) => p.sColour)).toEqual([RED, RED]);
    // Top seen from above (back up), bottom from below (front up, its centre at y 280).
    expect(colourAt(a, 0, -40)).toBe(YELLOW);
    expect(colourAt(a, 0, 90)).toBe(RED);
    expect(colourAt(a, 0, -90)).toBe(ORANGE);
    expect(colourAt(a, 90, 0)).toBe(GREEN);
    expect(colourAt(a, -90, 0)).toBe(BLUE);
    expect(colourAt(a, 0, 280)).toBe(WHITE);
    expect(colourAt(a, 0, 190)).toBe(RED);
    expect(colourAt(a, 90, 280)).toBe(GREEN);
  });

  it("a slash turns the right half about the left-right axis and flips the middle", () => {
    const a = square1Polygons("/");
    /** Point at a radius and an angle clockwise from the top of the screen, in the top layer. */
    const at = (nRadius: number, nDegrees: number) => colourAt(a, nRadius * Math.sin((nDegrees * Math.PI) / 180), -nRadius * Math.cos((nDegrees * Math.PI) / 180));
    // Top units 6-11 now hold bottom units 12-17: the front edge (white, red) just right of the back cut,
    // red outside, then the front right corner (white face).
    expect(at(40, 30)).toBe(WHITE);
    expect(at(85, 30)).toBe(RED);
    expect(at(40, 60)).toBe(WHITE);
    // Left half untouched; the middle's right part shows the back colour.
    expect(at(40, 225)).toBe(YELLOW);
    expect(a[1]?.sColour).toBe(ORANGE);
  });

  it("(3, 0) turns the top clockwise seen from above; an illegal slash throws", () => {
    // The front edge (red sticker at the bottom of the top layer) moves towards the left.
    const a = square1Polygons("(3, 0)");
    expect(colourAt(a, -90, 0)).toBe(RED);
    expect(() => square1Polygons("(2, 0) /")).toThrow();
  });
});
