import { afterEach, describe, expect, it, vi } from "vitest";

describe("unlockAudio (iOS)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("tries again after a press that was no gesture and after the audio was interrupted", async () => {
    const ctx = { state: "suspended", resume: vi.fn(() => Promise.resolve()) };
    const speak = vi.fn();
    vi.stubGlobal("window", { AudioContext: function AudioContext() { return ctx; } });
    vi.stubGlobal("SpeechSynthesisUtterance", class { volume = 1; });
    vi.stubGlobal("speechSynthesis", { speak });
    const navigator = { userActivation: { isActive: false } };
    vi.stubGlobal("navigator", navigator);
    const { unlockAudio } = await import("@/lib/platform/audio");
    unlockAudio(); // touch start: no gesture for iOS
    expect(speak).not.toHaveBeenCalled();
    navigator.userActivation.isActive = true;
    unlockAudio(); // touch end
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(speak).toHaveBeenCalledTimes(1);
    ctx.state = "running";
    unlockAudio();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    ctx.state = "interrupted"; // a call, or the app was in the background
    unlockAudio();
    expect(ctx.resume).toHaveBeenCalledTimes(3);
    expect(speak).toHaveBeenCalledTimes(1);
  });
});
