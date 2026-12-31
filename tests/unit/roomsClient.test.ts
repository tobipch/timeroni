import { afterEach, expect, it, vi } from "vitest";
import * as z from "zod/mini";
import { mergeRoomState, postRoomApi, type RoomStateBase } from "@/lib/rooms/client";

const state = (nVersion: number, nRound: number, aRounds: number[]): RoomStateBase & { nRound: number } => ({ code: "ABCD", nVersion, nRound, rounds: aRounds.map((n) => ({ n })) });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("adds new rounds and ignores answers that are older than the state on screen", () => {
  const now = state(7, 3, [1, 2]);
  expect(mergeRoomState(now, { bUnchanged: false, state: state(8, 4, [3]) })).toEqual(state(8, 4, [1, 2, 3]));
  // A slow poll, asked for before the own result went out.
  expect(mergeRoomState(now, { bUnchanged: false, state: state(6, 2, [1]) })).toBe(now);
  expect(mergeRoomState(now, { bUnchanged: true, nVersion: 7 })).toBe(now);
  // Another room starts from its own state.
  const other = { ...state(1, 1, []), code: "WXYZ" };
  expect(mergeRoomState(now, { bUnchanged: false, state: other })).toBe(other);
});

it("a request without an answer ends as no connection", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", (_sUrl: string, { signal }: { signal: AbortSignal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason as Error))));
  const result = postRoomApi("/api/battle", {}, z.object({}));
  await vi.advanceTimersByTimeAsync(15_000);
  expect(await result).toEqual({ bOk: false, code: "offline" });
});
