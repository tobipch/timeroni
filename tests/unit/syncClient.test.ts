import { afterEach, beforeEach, expect, it, vi } from "vitest";

/* The browser side of the sync: when the account is asked for again. */

const setUser = vi.fn();
let send: ((request: unknown) => Promise<unknown>) | null = null;

vi.mock("@/lib/data/client", () => ({ getDataStore: () => ({ subscribe: () => () => undefined, logError: () => undefined }) }));
vi.mock("@/lib/sync/engine", () => ({
  SyncHttpError: class extends Error {},
  SyncEngine: class {
    constructor(deps: { send: typeof send }) {
      send = deps.send;
    }
    setUser = setUser;
    request = () => undefined;
    changed = () => undefined;
    flush = () => undefined;
  },
}));

const user = { id: "u1", name: "A", image: null, wcaId: null };
let aAnswers: Response[] = [];
let fakeDocument: EventTarget & { visibilityState: string };

beforeEach(() => {
  vi.resetModules();
  setUser.mockClear();
  fakeDocument = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("document", fakeDocument);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage: { getItem: () => null, setItem: () => undefined } }));
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("fetch", vi.fn(async () => aAnswers.shift() ?? new Response("", { status: 500 })));
});
afterEach(() => vi.unstubAllGlobals());

it("a failed account check is repeated when the app comes back to the front", async () => {
  aAnswers = [new Response("", { status: 500 }), Response.json({ bConfigured: true, user })];
  const { getAccount, startSync } = await import("@/lib/sync/client");
  const stop = startSync();
  await vi.waitFor(() => expect(getAccount().status).toBe("unknown"));
  fakeDocument.dispatchEvent(new Event("visibilitychange"));
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: "ready", user }));
  expect(setUser).toHaveBeenCalledWith("u1");
  // Known now: no more questions.
  fakeDocument.dispatchEvent(new Event("visibilitychange"));
  expect(fetch).toHaveBeenCalledTimes(2);
  stop();
});

it("an expired session shows as signed out", async () => {
  aAnswers = [Response.json({ bConfigured: true, user }), new Response("", { status: 401 })];
  const { getAccount, startSync } = await import("@/lib/sync/client");
  const stop = startSync();
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ user }));
  await expect(send?.({})).rejects.toThrow();
  expect(getAccount()).toMatchObject({ status: "ready", bConfigured: true, user: null });
  stop();
});
