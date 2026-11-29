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

describe("gesture activation distance", () => {
  it("scales start and minimum distance with the setting", () => {
    expect(N_SWIPE_START_PX).toBe(25);
    expect(isSwipeStarted(0, 49, 100)).toBe(false);
    expect(isSwipeStarted(0, 50, 100)).toBe(true);
    expect(classifySwipe(99, 0, 100)).toBeNull();
    expect(classifySwipe(-100, 0, 100)).toBe("left");
    expect(classifySwipe(0, 20, 20)).toBe("down");
  });
});
