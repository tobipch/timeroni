import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/feedback/route";
import { feedbackDevice, sendFeedback } from "@/lib/feedback/client";
import {
  feedbackDeviceId, getFeedbackHint, isFeedbackDue, markFeedbackDismissed, markFeedbackSent, N_FEEDBACK_MAX_DISMISSALS, N_FEEDBACK_MIN_AGE_MS,
  N_FEEDBACK_PAUSE_MS, readFeedbackState, setFeedbackHint, subscribeFeedbackHint,
} from "@/lib/feedback/hint";
import { feedbackRequestSchema, N_FEEDBACK_DEVICE_MAX, N_FEEDBACK_IP_MAX, N_FEEDBACK_MAX, type FeedbackRequest } from "@/lib/feedback/protocol";
import * as schema from "@/lib/server/db/schema";
import { addFeedback, archiveFeedback, listFeedback } from "@/lib/server/feedback";
import { pruneRateLimits, upsertUser, type Db } from "@/lib/server/sync";
import { testDb } from "./testDb";

// Auth.js imports "next/server", which only resolves inside Next.
vi.mock("@/lib/server/auth", () => ({ auth: vi.fn() }));

const N_DAY = 86_400_000;
const N_NOW = 1000 * N_DAY + 1;
const request = (patch: Partial<FeedbackRequest> = {}): FeedbackRequest => ({ text: "Idea", device: "iPhone", bInstalled: true, bWithAccount: false, sDeviceId: "device-0001", ...patch });

function stubStorage(): Map<string, string> {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (s: string) => m.get(s) ?? null, setItem: (s: string, v: string) => void m.set(s, v) });
  return m;
}

beforeEach(() => void stubStorage());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("feedback banner rules", () => {
  const fresh = { nAnsweredAt: 0, nDismissed: 0 };
  it("asks from 7 days after the first use", () => {
    expect(isFeedbackDue(fresh, N_NOW - N_FEEDBACK_MIN_AGE_MS, N_NOW)).toBe(true);
    expect(isFeedbackDue(fresh, N_NOW - N_FEEDBACK_MIN_AGE_MS + 1, N_NOW)).toBe(false);
    expect(isFeedbackDue(fresh, 0, N_NOW)).toBe(false);
  });

  it("pauses 90 days after an answer and ends after the second X", () => {
    markFeedbackSent(N_NOW);
    expect(isFeedbackDue(readFeedbackState(), 1, N_NOW + N_FEEDBACK_PAUSE_MS - 1)).toBe(false);
    expect(isFeedbackDue(readFeedbackState(), 1, N_NOW + N_FEEDBACK_PAUSE_MS)).toBe(true);
    for (let i = 0; i < N_FEEDBACK_MAX_DISMISSALS; i++) markFeedbackDismissed(N_NOW);
    expect(isFeedbackDue(readFeedbackState(), 1, N_NOW + 10 * N_FEEDBACK_PAUSE_MS)).toBe(false);
  });

  it("keeps one device id, survives broken and blocked storage", () => {
    const sId = feedbackDeviceId();
    expect(feedbackRequestSchema.safeParse(request({ sDeviceId: sId })).success).toBe(true);
    expect(feedbackDeviceId()).toBe(sId);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("localStorage", {
      getItem: () => "{broken",
      setItem: () => {
        throw new Error("blocked");
      },
    });
    markFeedbackSent(1);
    expect(readFeedbackState()).toEqual({ nAnsweredAt: 0, nDismissed: 0, sDeviceId: "" });
    expect(warn).toHaveBeenCalled();
  });

  it("tells the banner only about changes", () => {
    const listener = vi.fn();
    const off = subscribeFeedbackHint(listener);
    setFeedbackHint(true);
    setFeedbackHint(true);
    expect(getFeedbackHint()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    setFeedbackHint(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("sending", () => {
  it("names the device type", () => {
    expect(feedbackDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)", 5)).toBe("iPhone");
    expect(feedbackDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 5)).toBe("iPad");
    expect(feedbackDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 0)).toBe("Computer");
    expect(feedbackDevice("Mozilla/5.0 (Linux; Android 14)", 5)).toBe("Android");
  });

  it("answers null when stored, otherwise a message", async () => {
    vi.stubGlobal("navigator", { userAgent: "Android", platform: "", maxTouchPoints: 5 });
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429 })).mockResolvedValueOnce(new Response(null, { status: 503 })).mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendFeedback("x", false)).toContain("tomorrow");
    expect(await sendFeedback("x", false)).toContain("later");
    expect(await sendFeedback("x", false)).toContain("online");
    expect(readFeedbackState().nAnsweredAt).toBe(0);
    expect(await sendFeedback(" x ", true)).toBeNull();
    expect(readFeedbackState().nAnsweredAt).toBeGreaterThan(0);
    expect(JSON.parse((fetchMock.mock.calls[3]?.[1] as { body: string }).body)).toMatchObject({ text: "x", device: "Android", bInstalled: false, bWithAccount: true });
  });

  it("accepts only text of 1 to 1000 characters", () => {
    expect(feedbackRequestSchema.safeParse(request({ text: "  " })).success).toBe(false);
    expect(feedbackRequestSchema.safeParse(request({ text: "x".repeat(N_FEEDBACK_MAX + 1) })).success).toBe(false);
    expect(feedbackRequestSchema.parse(request({ text: " hi " })).text).toBe("hi");
  });
});

describe("feedback on the server", () => {
  const serverDb = async (): Promise<Db> => (await testDb()).db as unknown as Db;

  it("stores and lists newest first; an archived one is only in the archive", async () => {
    const db = await serverDb();
    await addFeedback(db, request({ text: "First \u{1F600}" }), "ip", N_NOW);
    await addFeedback(db, request({ text: "Second", device: "Computer", bInstalled: false }), "ip", N_NOW + 1);
    const inbox = await listFeedback(db);
    expect(inbox).toMatchObject({ nOpen: 2, nArchived: 0, aItems: [{ text: "Second", device: "Computer", bInstalled: false }, { text: "First \u{1F600}", at: N_NOW }] });
    expect((await listFeedback(db, true)).aItems).toEqual([]);
    const [second, first] = inbox.aItems;
    if (!first || !second) throw new Error("rows missing");
    await archiveFeedback(db, first.id);
    expect(await listFeedback(db)).toEqual({ nOpen: 1, nArchived: 1, aItems: [second] });
    expect(await listFeedback(db, true)).toEqual({ nOpen: 1, nArchived: 1, aItems: [first] });
  });

  it("shows the account of signed-in users; others and removed accounts stay anonymous", async () => {
    const db = await serverDb();
    await upsertUser(db, { id: "7", wcaId: "2016ABCD01", name: "Anna", avatarUrl: null }, N_NOW);
    await addFeedback(db, request({ text: "Anonymous" }), "ip", N_NOW);
    await addFeedback(db, request({ text: "Signed in" }), "ip", N_NOW + 1, "7");
    expect((await listFeedback(db)).aItems).toMatchObject([{ text: "Signed in", sName: "Anna", sWcaId: "2016ABCD01" }, { text: "Anonymous", sName: null, sWcaId: null }]);
    await db.delete(schema.users);
    expect((await listFeedback(db)).aItems).toMatchObject([{ text: "Signed in", sName: null }, { text: "Anonymous", sName: null }]);
    // Older app versions promised to send without a name: no flag, no account.
    expect(feedbackRequestSchema.parse({ text: "x", device: "iPad", bInstalled: true, sDeviceId: "device-0001" }).bWithAccount).toBe(false);
  });

  it("limits per device and per IP address for the whole day, also after old limit rows are deleted", async () => {
    const db = await serverDb();
    for (let i = 0; i < N_FEEDBACK_DEVICE_MAX; i++) expect(await addFeedback(db, request(), "a", N_NOW)).toBe(true);
    await pruneRateLimits(db, N_NOW + 20 * 3_600_000);
    expect(await addFeedback(db, request(), "a", N_NOW + 20 * 3_600_000)).toBe(false);
    expect(await addFeedback(db, request(), "a", N_NOW + N_DAY)).toBe(true);
    for (let i = 0; i < N_FEEDBACK_IP_MAX; i++) expect(await addFeedback(db, request({ sDeviceId: `other-device-${i}` }), "b", N_NOW)).toBe(true);
    expect(await addFeedback(db, request({ sDeviceId: "one-more-device" }), "b", N_NOW)).toBe(false);
    await pruneRateLimits(db, N_NOW + 3 * N_DAY);
    expect(await db.select().from(schema.rateLimits)).toEqual([]);
  });

  it("the route refuses broken requests and answers 503 without a database or while it is paused", async () => {
    const post = (sBody: string) => POST(new Request("https://x/api/feedback", { method: "POST", body: sBody }));
    vi.stubEnv("MARIADB_URL", "");
    vi.stubEnv("DATABASE_URL", "");
    expect((await post("{}")).status).toBe(503);
    vi.stubEnv("MARIADB_URL", "mysql://nobody@db.invalid/none");
    expect((await post("{broken")).status).toBe(400);
    expect((await post("{}")).status).toBe(400);
    expect((await post("x".repeat(9000))).status).toBe(413);
    vi.stubEnv("SYNC_PAUSED", "1");
    expect((await post(JSON.stringify(request()))).status).toBe(503);
  });
});
