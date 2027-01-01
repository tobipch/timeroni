import { describe, expect, it, vi } from "vitest";
import { roomPollMs } from "@/components/tools/useRoom";
import { noteInput, quietMs, watchInput } from "@/lib/platform/lastInput";

describe("polls of a room", () => {
  it("are quick while something happens and rare in a room that was left open", () => {
    const poll = (nQuietMs: number, bWaiting = false, bAttempt = false) => roomPollMs({ nQuietMs, bWaiting, bAttempt });
    expect([poll(0), poll(0, true), poll(30_000, true), poll(0, true, true)]).toEqual([2000, 1000, 2000, 25_000]);
    expect([poll(3 * 60_000, true), poll(10 * 60_000)]).toEqual([5000, 30_000]);
  });

  it("know when somebody last touched the page", () => {
    const fakeWindow = new EventTarget();
    vi.stubGlobal("window", fakeWindow);
    const listener = vi.fn();
    const unwatch = watchInput(listener);
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    expect(quietMs()).toBeGreaterThanOrEqual(59_000);
    fakeWindow.dispatchEvent(new Event("keydown"));
    expect([quietMs(), listener.mock.calls.length]).toEqual([0, 1]);
    unwatch();
    fakeWindow.dispatchEvent(new Event("keydown"));
    expect(listener).toHaveBeenCalledTimes(1);
    noteInput();
    now.mockRestore();
    vi.unstubAllGlobals();
  });
});
