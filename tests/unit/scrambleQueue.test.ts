import { describe, expect, it, vi } from "vitest";
import { A_RETRY_DELAYS_MS, ScrambleQueue } from "@/lib/scramble/scrambleQueue";

interface Pending {
  eventId: string;
  resolve: (s: string) => void;
  reject: (e: unknown) => void;
}

function setup(eventId = "333") {
  const aPending: Pending[] = [];
  const generate = vi.fn(
    (sEventId: string) =>
      new Promise<string>((resolve, reject) => {
        aPending.push({ eventId: sEventId, resolve, reject });
      }),
  );
  const aScheduled: { fn: () => void; nMs: number }[] = [];
  const queue = new ScrambleQueue(generate, eventId, (fn, nMs) => aScheduled.push({ fn, nMs }));
  return { queue, generate, aPending, aScheduled };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("ScrambleQueue", () => {
  it("loads the first scramble and prefetches the next", async () => {
    const { queue, generate, aPending } = setup();
    const listener = vi.fn();
    queue.subscribe(listener);
    queue.start();
    expect(queue.getSnapshot()).toEqual({ status: "loading", eventId: "333" });
    aPending[0]?.resolve("R U");
    await flush();
    expect(queue.getSnapshot()).toEqual({ status: "ready", eventId: "333", scramble: "R U" });
    expect(generate).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalled();
  });

  it("advance uses a resolved prefetch synchronously", async () => {
    const { queue, aPending } = setup();
    queue.start();
    aPending[0]?.resolve("A");
    await flush();
    aPending[1]?.resolve("B");
    await flush();
    queue.advance();
    expect(queue.getSnapshot()).toEqual({ status: "ready", eventId: "333", scramble: "B" });
  });

  it("advance waits for a pending prefetch", async () => {
    const { queue, aPending } = setup();
    queue.start();
    aPending[0]?.resolve("A");
    await flush();
    queue.advance();
    expect(queue.getSnapshot().status).toBe("loading");
    aPending[1]?.resolve("B");
    await flush();
    expect(queue.getSnapshot()).toEqual({ status: "ready", eventId: "333", scramble: "B" });
  });

  it("does not prefetch while paused, resumes afterwards", async () => {
    const { queue, generate, aPending } = setup();
    queue.pause();
    queue.start();
    aPending[0]?.resolve("A");
    await flush();
    expect(generate).toHaveBeenCalledTimes(1);
    queue.resume();
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("setEvent discards stale results", async () => {
    const { queue, aPending } = setup();
    queue.start();
    queue.setEvent("222");
    aPending[0]?.resolve("old");
    await flush();
    expect(queue.getSnapshot()).toEqual({ status: "loading", eventId: "222" });
    aPending[1]?.resolve("new");
    await flush();
    expect(queue.getSnapshot()).toEqual({ status: "ready", eventId: "222", scramble: "new" });
    // Same event again is a no-op.
    queue.setEvent("222");
    expect(queue.getSnapshot().status).toBe("ready");
  });

  it("shows errors and retries automatically with backoff, then stops", async () => {
    const { queue, aPending, aScheduled } = setup();
    queue.start();
    aPending[0]?.reject(new Error("boom"));
    await flush();
    expect(queue.getSnapshot()).toEqual({ status: "error", eventId: "333", message: "boom" });
    for (let i = 0; i < A_RETRY_DELAYS_MS.length; i++) {
      expect(aScheduled[i]?.nMs).toBe(A_RETRY_DELAYS_MS[i]);
      aScheduled[i]?.fn();
      expect(queue.getSnapshot().status).toBe("loading");
      aPending[i + 1]?.reject("plain");
      await flush();
      expect(queue.getSnapshot()).toEqual({ status: "error", eventId: "333", message: "plain" });
    }
    expect(aScheduled).toHaveLength(A_RETRY_DELAYS_MS.length);
    queue.retry();
    aPending[A_RETRY_DELAYS_MS.length + 1]?.resolve("ok");
    await flush();
    expect(queue.getSnapshot().status).toBe("ready");
    // Retry is ignored when not in error state.
    queue.retry();
    expect(queue.getSnapshot().status).toBe("ready");
  });

  it("a scheduled retry is ignored after the event changed", async () => {
    const { queue, aPending, aScheduled, generate } = setup();
    queue.start();
    aPending[0]?.reject(new Error("x"));
    await flush();
    queue.setEvent("444");
    const nCalls = generate.mock.calls.length;
    aScheduled[0]?.fn();
    expect(generate).toHaveBeenCalledTimes(nCalls);
  });

  it("setEvent with the same event retries after an error", async () => {
    const { queue, aPending, generate } = setup();
    queue.start();
    aPending[0]?.reject(new Error("x"));
    await flush();
    queue.setEvent("333");
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("a failed prefetch is dropped and regenerated on advance", async () => {
    const { queue, aPending, generate } = setup();
    queue.start();
    aPending[0]?.resolve("A");
    await flush();
    aPending[1]?.reject(new Error("prefetch failed"));
    await flush();
    queue.advance();
    expect(generate).toHaveBeenCalledTimes(3);
    aPending[2]?.resolve("C");
    await flush();
    expect(queue.getSnapshot()).toEqual({ status: "ready", eventId: "333", scramble: "C" });
  });

  it("setEvent starts a queue that was never started", () => {
    const { queue, generate } = setup();
    queue.setEvent("333");
    expect(generate).toHaveBeenCalledWith("333");
    queue.setEvent("333");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("unsubscribe stops notifications", () => {
    const { queue } = setup();
    const listener = vi.fn();
    const unsubscribe = queue.subscribe(listener);
    unsubscribe();
    queue.start();
    expect(listener).not.toHaveBeenCalled();
  });

  it("show replaces the current scramble and ignores the load in flight", async () => {
    const { queue, aPending } = setup();
    queue.start();
    queue.show("F2 B2");
    expect(queue.getSnapshot()).toEqual({ status: "ready", eventId: "333", scramble: "F2 B2" });
    aPending[0]?.resolve("R U");
    await flush();
    expect(queue.getSnapshot()).toEqual({ status: "ready", eventId: "333", scramble: "F2 B2" });
    aPending[1]?.resolve("L D");
    await flush();
    queue.advance();
    expect(queue.getSnapshot()).toEqual({ status: "ready", eventId: "333", scramble: "L D" });
  });
});
