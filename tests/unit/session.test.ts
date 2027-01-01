import { beforeEach, expect, it, vi } from "vitest";

/* Who asks: the cookie is checked once in a few minutes per server instance. */

const auth = vi.fn();
const ensureUser = vi.fn(async () => undefined);
vi.mock("@/lib/server/auth", () => ({ auth }));
vi.mock("@/lib/server/sync", () => ({ ensureUser }));
const { ensureSessionUser, sessionUser } = await import("@/lib/server/session");

const ask = (sCookie?: string) => new Request("https://x.test/", sCookie ? { headers: { cookie: sCookie } } : {});
beforeEach(() => {
  auth.mockReset();
  ensureUser.mockClear();
});

it("remembers a signed-in person for five minutes, per cookie", async () => {
  auth.mockResolvedValue({ user: { id: "u1", name: "A" } });
  const user = await sessionUser(ask("s=1"), 0);
  expect(user).toEqual({ id: "u1", wcaId: null, name: "A", avatarUrl: null });
  expect(await sessionUser(ask("s=1"), 299_000)).toBe(user);
  expect(auth).toHaveBeenCalledTimes(1);
  auth.mockResolvedValue({ user: { id: "u2", name: "B" } });
  expect((await sessionUser(ask("s=2"), 0))?.id).toBe("u2");
  // Checked again: the session has ended meanwhile.
  auth.mockResolvedValue(null);
  expect(await sessionUser(ask("s=1"), 300_000)).toBeNull();
  expect(await sessionUser(ask("s=1"), 300_000)).toBeNull();
  expect(auth).toHaveBeenCalledTimes(4);
});

it("no cookie is nobody, and the account row is written once", async () => {
  expect(await sessionUser(ask(), 0)).toBeNull();
  expect(auth).not.toHaveBeenCalled();
  auth.mockResolvedValue({ user: { id: "u3", name: "C" } });
  const request = ask("s=3");
  const user = await sessionUser(request, 0);
  if (!user) throw new Error("no user");
  ensureUser.mockRejectedValueOnce(new Error("no database"));
  await expect(ensureSessionUser({} as never, request, user, 0)).rejects.toThrow("no database");
  await ensureSessionUser({} as never, request, user, 0);
  await ensureSessionUser({} as never, request, user, 0);
  expect(ensureUser).toHaveBeenCalledTimes(2);
});
