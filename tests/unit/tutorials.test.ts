import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { A_GESTURE_GROUPS, A_TOOL_TUTORIALS, A_TUTORIALS, getTutorial, visibleCards } from "@/lib/tutorials/content";
import { A_TOOL_KEYS } from "@/lib/tutorials/toolIds";
import { defaultSettings, type Settings } from "@/lib/settings/schema";
import { A_SETUP, setupOptions } from "@/lib/tutorials/setup";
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
      ["advanced", 10],
    ]);
    expect(getTutorial("advanced").sTitle).toBe("Advanced");
    expect(() => getTutorial("tools" as never)).toThrow("Unknown tutorial");
  });

  it("uses each scene once and offers Try it on the gesture cards", () => {
    const aScenes = A_TUTORIALS.flatMap((t) => t.aCards.map((c) => c.scene));
    expect(new Set(aScenes).size).toBe(aScenes.length);
    expect(A_TUTORIALS.flatMap((t) => t.aCards.flatMap((c) => (c.tryIt ? [c.tryIt] : [])))).toEqual(["start", "swipe", "penalty", "quickSwitch", "multiphase"]);
  });

  it("shows the inspection card only with inspection on and the sync card only while signed out", () => {
    const basics = getTutorial("basics");
    const scenes = (bInspection: boolean, bSignedIn: boolean) => visibleCards(basics, { bInspection, bSignedIn }).map((c) => c.scene);
    expect(scenes(false, false)).not.toContain("inspection");
    expect(scenes(true, false)).toContain("inspection");
    expect(scenes(true, false)).toContain("keep");
    expect(scenes(true, true)).not.toContain("keep");
    expect(scenes(false, true)).toHaveLength(6);
    expect(visibleCards(getTutorial("advanced"), { bInspection: false, bSignedIn: true })).toHaveLength(10);
  });

  it("has one tutorial per tool, in the Tools list order, each opening with where to find it", () => {
    expect(A_TOOL_TUTORIALS.map((t) => t.tool)).toEqual([...A_TOOL_KEYS]);
    expect(A_TOOL_TUTORIALS.every((t) => t.id === `tool-${t.tool}` && t.aCards[0]?.sWhere)).toBe(true);
    expect(getTutorial("tool-solver").sTitle).toBe("Solver");
    const aScenes = A_TOOL_TUTORIALS.flatMap((t) => t.aCards.map((c) => c.scene));
    expect(new Set(aScenes).size).toBe(aScenes.length);
  });

  it("says on every Advanced card where to find it", () => {
    expect(getTutorial("advanced").aCards.every((c) => c.sWhere)).toBe(true);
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

describe("setup tutorial", () => {
  const base = defaultSettings;
  const current = (sId: string, patch: Partial<Settings>) => {
    const question = A_SETUP.find((q) => q.id === sId);
    if (!question) throw new Error(sId);
    const nIndex = question.current({ ...base, ...patch });
    return nIndex < 0 ? null : (question.aOptions[nIndex]?.id ?? null);
  };

  it("has the seven questions in order", () => {
    expect(A_SETUP.map((q) => q.id)).toEqual(["timing", "inspection", "hold", "update", "decimals", "image", "look"]);
  });

  it("marks the option the settings match, and each option's patch selects it", () => {
    expect(current("timing", {})).toBe("phone");
    expect(current("timing", { timerMode: "typing" })).toBe("typing");
    expect(current("inspection", { bInspection: true })).toBe("on");
    expect(current("inspection", { bInspection: false })).toBe("off");
    expect(current("hold", { nHoldMs: 500 })).toBe("500");
    expect(current("hold", { nHoldMs: 700 })).toBeNull();
    expect(current("update", { nTimerUpdate: -1 })).toBe("hidden");
    expect(current("update", { nTimerUpdate: 2 })).toBeNull();
    expect(current("decimals", { nTimesDp: 2 })).toBe("2");
    expect(current("image", { bShowScrambleImage: false })).toBe("none");
    expect(current("image", { bShowScrambleImage: true, scrambleImageSize: "large" })).toBe("large");
    expect(current("look", { bOverrideAppearance: false })).toBe("auto");
    expect(current("look", { bOverrideAppearance: true, bDarkMode: false })).toBe("light");
    for (const question of A_SETUP) {
      for (const option of question.aOptions) {
        if (option.id === "gan") continue;
        expect(question.aOptions[question.current({ ...base, ...option.patch })]?.id).toBe(option.id);
      }
    }
  });

  it("offers the GAN timer only with Bluetooth", () => {
    const timing = A_SETUP[0];
    if (!timing) throw new Error("timing");
    expect(setupOptions(timing, false).map((o) => o.id)).toEqual(["phone", "typing"]);
    expect(setupOptions(timing, true).map((o) => o.id)).toEqual(["phone", "typing", "gan"]);
  });
});
