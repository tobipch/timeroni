import { describe, expect, it } from "vitest";
import { classifySwipe, isSwipeStarted, N_SWIPE_MIN_PX, N_SWIPE_START_PX } from "@/lib/timer/gesture";

describe("swipe gestures", () => {
  it("a small movement stays a hold", () => {
    expect(isSwipeStarted(0, 0)).toBe(false);
    expect(isSwipeStarted(N_SWIPE_START_PX - 1, 0)).toBe(false);
    expect(isSwipeStarted(15, 20)).toBe(true);
  });
  it.each([
    [-80, 5, "left"],
    [80, -5, "right"],
    [3, -80, "up"],
    [-3, 80, "down"],
    [-N_SWIPE_MIN_PX, 0, "left"],
  ] as const)("(%i, %i) -> %s", (nDx, nDy, direction) => {
    expect(classifySwipe(nDx, nDy)).toBe(direction);
  });
  it("too short or diagonal swipes do nothing", () => {
    expect(classifySwipe(N_SWIPE_MIN_PX - 1, 0)).toBeNull();
    expect(classifySwipe(60, 60)).toBeNull();
    expect(classifySwipe(-60, 55)).toBeNull();
  });
});
