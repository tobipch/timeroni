import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { A_GESTURE_GROUPS, A_TUTORIALS, getTutorial } from "@/lib/tutorials/content";
import { getServerTutorialProgress, getTutorialProgress, markSeen, resetTutorialProgressCache, startCard, subscribeTutorialProgress } from "@/lib/tutorials/progress";

function memoryStorage(sInitial: string | null = null) {
  const M_ = new Map<string, string>();
  if (sInitial !== null) M_.set("timeroni.tutorials", sInitial);
  return {
    getItem: (sKey: string) => M_.get(sKey) ?? null,
    setItem: (sKey: string, sValue: string) => {
      M_.set(sKey, sValue);
    },
    M_,
  };
}

describe("tutorial content", () => {
  it("has the basics and advanced tutorials with the approved card counts", () => {
    expect(A_TUTORIALS.map((t) => [t.id, t.aCards.length])).toEqual([
      ["basics", 8],
      ["advanced", 9],
    ]);
    expect(getTutorial("advanced").sTitle).toBe("Advanced");
    expect(() => getTutorial("tools" as never)).toThrow("Unknown tutorial");
  });

  it("uses each scene once and offers Try it on the gesture cards", () => {
    const aScenes = A_TUTORIALS.flatMap((t) => t.aCards.map((c) => c.scene));
    expect(new Set(aScenes).size).toBe(aScenes.length);
    expect(A_TUTORIALS.flatMap((t) => t.aCards.flatMap((c) => (c.tryIt ? [c.tryIt] : [])))).toEqual(["start", "swipe", "penalty", "quickSwitch", "multiphase"]);
  });

  it("lists gestures only, no keyboard shortcuts (user decision)", () => {
    expect(A_GESTURE_GROUPS.map((g) => g.sTitle)).toEqual(["Timer", "Scramble", "Times", "Sessions and Stats"]);
    const sAll = JSON.stringify(A_GESTURE_GROUPS);
    expect(sAll).not.toMatch(/keyboard|Space|Esc/i);
  });
});

describe("tutorial progress", () => {
  beforeEach(() => resetTutorialProgressCache());
  afterEach(() => vi.unstubAllGlobals());

  it("starts empty and remembers the highest count seen", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    const onChange = vi.fn();
    const unsubscribe = subscribeTutorialProgress(onChange);
    expect(getTutorialProgress()).toEqual({});
    markSeen("basics", 3);
    markSeen("basics", 2);
    expect(getTutorialProgress()).toEqual({ basics: 3 });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(storage.M_.get("timeroni.tutorials")).toBe('{"basics":3}');
    unsubscribe();
    markSeen("advanced", 1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(getServerTutorialProgress()).toEqual({});
  });

  it("reads stored progress and ignores invalid or unreadable values", () => {
    vi.stubGlobal("localStorage", memoryStorage('{"advanced":4}'));
    expect(getTutorialProgress()).toEqual({ advanced: 4 });
    resetTutorialProgressCache();
    vi.stubGlobal("localStorage", memoryStorage('{"advanced":-1}'));
    expect(getTutorialProgress()).toEqual({});
    resetTutorialProgressCache();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("localStorage", memoryStorage("{broken"));
    expect(getTutorialProgress()).toEqual({});
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("keeps the count in memory when storage refuses the write", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    markSeen("advanced", 2);
    expect(getTutorialProgress()).toEqual({ advanced: 2 });
    expect(warn).toHaveBeenCalledWith("Tutorial progress not saved", expect.any(Error));
    warn.mockRestore();
  });

  it("opens at the first unseen card, or the first when done or new", () => {
    expect(startCard(0, 8)).toBe(0);
    expect(startCard(3, 8)).toBe(3);
    expect(startCard(8, 8)).toBe(0);
  });
});
