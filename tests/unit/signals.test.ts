import { afterEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/server/db/schema";
import { N_SIGNALS_KEEP_DAYS, recordSignals, signalsStats } from "@/lib/server/signals";
import { browserOf, countError, countSignal, errorPlace, noteDelete, notePenalty, noteSolve, startSignals, systemOf, takeReport } from "@/lib/signals/collect";
import { knownError } from "@/lib/signals/known";
import { errorArea, errorCode, isRising, signalsReportSchema, signalsStatsSchema, type SignalsReport } from "@/lib/signals/protocol";
import type { Db } from "@/lib/server/sync";
import { testDb } from "./testDb";

const N_DAY = 86_400_000;
const S_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const S_CHROME = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";

afterEach(() => vi.unstubAllGlobals());

describe("error areas and codes", () => {
  it("a code per kind of message, whatever ids, numbers and names are in it", () => {
    const n = errorCode('Invalid solve record 3f2b8c1e-1111-4222-8333-444455556666 skipped: "Anna" at 12');
    expect(errorCode('Invalid solve record 9a2b8c1e-1111-4222-8333-444455550000 skipped: "Ben" at 7')).toBe(n);
    expect(errorCode("Something else")).not.toBe(n);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThan(10_000);
  });
  it("known numbers in plain words (as seen on the admin page 2027-01-01)", () => {
    const sLost = "Connection to the local database lost";
    expect([3317, 6041, 8289, 7454].map(knownError)).toEqual([sLost, sLost, sLost, sLost]);
    expect([7868, 9129, 4078, 3864, 3666].map(knownError)).toEqual(["Local database: transaction aborted", "Server answered with an error", "No answer in time", "Offline version not installed", "Script error without details (the browser hides them)"]);
    expect(knownError(2717)).toBeUndefined();
  });
  it("kind and place of an uncaught error, never its text or a page address", () => {
    const error = new TypeError("Anna is not a function");
    error.stack = "a@https://timeroni.vercel.app/_next/static/chunks/3s-a~b.js:1:2345\nb@https://timeroni.vercel.app/x.js:2:3";
    expect(errorPlace(error)).toBe("TypeError 3s-a~b.js:1:2345");
    error.stack = "    at f (https://timeroni.vercel.app/x.js?dpl=1:2:3)";
    expect(errorPlace(error)).toBe("TypeError x.js:2:3");
    error.stack = "global code@https://timeroni.vercel.app/friend/ABC:1:2";
    expect(errorPlace(error)).toBe("TypeError");
    expect(errorPlace(null, { filename: "", lineno: 0, colno: 0 })).toBe("NoDetails");
    expect(errorPlace(null, { filename: "https://x.ch/y.js", lineno: 4, colno: 5 })).toBe("NoDetails y.js:4:5");
    expect(errorPlace("Anna")).toBe("Other");
    takeReport();
    vi.stubGlobal("navigator", { userAgent: S_IPHONE, maxTouchPoints: 5 });
    countError("app", "x", "TypeError x.js:2:3");
    const report = takeReport();
    expect(signalsReportSchema.safeParse(report).success).toBe(true);
    expect(report?.errors[0]?.place).toBe("TypeError x.js:2:3");
    expect(signalsReportSchema.safeParse({ ...report, errors: [{ area: "app", code: 1, n: 1, place: "Anna was here" }] }).success).toBe(false);
  });
  it("maps the sources of the error log", () => {
    expect(["sync", "Daily stats", "Alg Trainer cases", "MultiBLD scrambles"].map(errorArea)).toEqual(["sync", "daily", "alg trainer", "other"]);
  });
  it("rising: new, or doubled and five more", () => {
    expect([isRising(0, 0), isRising(1, 0), isRising(4, 2), isRising(12, 6), isRising(9, 8)]).toEqual([false, true, false, true, false]);
  });
});

describe("counting in the browser", () => {
  it("counts, notes quick deletes and undone penalties, and empties itself", () => {
    vi.stubGlobal("navigator", { userAgent: S_IPHONE, maxTouchPoints: 5 });
    takeReport();
    expect(takeReport()).toBeNull();
    noteDelete({ createdAt: 0 }, 9_000);
    noteDelete({ createdAt: 0 }, 11_000);
    notePenalty("a", "none", "none", 0);
    notePenalty("a", "none", "plus2", 0);
    notePenalty("a", "plus2", "none", 5_000);
    // Too late, and another solve: no sign of a wrong button.
    notePenalty("a", "none", "dnf", 10_000);
    notePenalty("a", "dnf", "none", 30_000);
    notePenalty("b", "none", "dnf", 30_000);
    countSignal("misstart");
    countSignal("misstart");
    countError("sync", "Failed 12");
    countError("sync", "Failed 13");
    const report = takeReport();
    expect(signalsReportSchema.safeParse(report).success).toBe(true);
    expect(report).toEqual({
      version: "dev",
      browser: "Safari",
      system: "iOS",
      counts: [{ counter: "deleted_fast", n: 1 }, { counter: "penalty_undone", n: 1 }, { counter: "misstart", n: 2 }],
      errors: [{ area: "sync", code: errorCode("Failed 12"), n: 2 }],
    });
    for (let i = 0; i < 30; i++) countError("ui", "x".repeat(i + 1));
    expect(takeReport()?.errors).toHaveLength(20);
  });

  it("knows browsers and systems", () => {
    const aAgents = [S_CHROME, `${S_CHROME} SamsungBrowser/27.0`, `${S_CHROME} EdgA/140`, "Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/140.0", "curl/8"];
    expect(aAgents.map(browserOf)).toEqual(["Chrome", "Samsung", "Edge", "Firefox", "Other"]);
    expect([systemOf(S_CHROME, false), systemOf("Macintosh", true), systemOf("Macintosh", false)]).toEqual(["Android", "iOS", "Computer"]);
  });

  it("sends when the page is hidden, only when there is something, and by fetch when the beacon is refused", () => {
    const listeners = new Map<string, (event: Event) => void>();
    const aSent: string[] = [];
    const fetchMock = vi.fn(() => Promise.reject(new Error("offline")));
    const elDocument = { visibilityState: "visible" };
    vi.stubGlobal("addEventListener", (sType: string, fn: (event: Event) => void) => listeners.set(sType, fn));
    vi.stubGlobal("location", { pathname: "/" });
    vi.stubGlobal("document", elDocument);
    vi.stubGlobal("navigator", { userAgent: S_CHROME, maxTouchPoints: 5, sendBeacon: (_sUrl: string, sBody: string) => aSent.push(sBody) < 2 });
    vi.stubGlobal("fetch", fetchMock);
    startSignals();
    startSignals();
    noteSolve(25_000);
    noteSolve(1);
    const fire = (sType: string) => listeners.get(sType)?.(new Event(sType));
    fire("visibilitychange");
    expect(aSent).toHaveLength(0);
    elDocument.visibilityState = "hidden";
    fire("visibilitychange");
    expect((JSON.parse(aSent[0] as string) as SignalsReport).counts).toEqual([{ counter: "visit", n: 1 }, { counter: "first_30s", n: 1 }]);
    fire("pagehide");
    expect(aSent).toHaveLength(1);
    countSignal("save_failed");
    fire("pagehide");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("first solve: buckets, and none for a visit that began on another page", async () => {
    for (const [nMs, sCounter] of [[9_000, "first_10s"], [59_000, "first_60s"], [90_000, "first_later"], [1_000, null]] as const) {
      vi.resetModules();
      const collect = await import("@/lib/signals/collect");
      vi.stubGlobal("navigator", { userAgent: S_CHROME, maxTouchPoints: 0 });
      vi.stubGlobal("addEventListener", () => undefined);
      vi.stubGlobal("location", { pathname: sCounter ? "/" : "/stats" });
      collect.startSignals();
      collect.noteSolve(nMs);
      expect(collect.takeReport()?.counts.map((c) => c.counter)).toEqual(sCounter ? ["visit", sCounter] : ["visit"]);
    }
  });
});

describe("signals on the server", () => {
  const report = (patch: Partial<SignalsReport> = {}): SignalsReport => ({ version: "2026-12-23 abc1234", browser: "Safari", system: "iOS", counts: [], errors: [], ...patch });

  it("adds up per day and compares the last 7 days with the week before", async () => {
    const db = (await testDb()).db as unknown as Db;
    const nNow = 1000 * N_DAY + 1;
    await recordSignals(db, report(), nNow);
    await recordSignals(db, report({ counts: [{ counter: "visit", n: 1 }], errors: [{ area: "sync", code: 42, n: 2 }] }), nNow);
    await recordSignals(db, report({ counts: [{ counter: "visit", n: 1 }], errors: [{ area: "sync", code: 42, n: 1 }] }), nNow);
    await recordSignals(db, report({ version: "2026-12-10 0000001", browser: "Chrome", system: "Android", counts: [{ counter: "visit", n: 5 }], errors: [{ area: "sync", code: 42, n: 4 }, { area: "ui", code: 7, n: 9 }] }), nNow - 7 * N_DAY);
    await recordSignals(db, report({ version: "2026-11-30 0000000", errors: [{ area: "ui", code: 7, n: 1 }, { area: "app", code: 1, n: 1 }] }), nNow - 20 * N_DAY);
    const stats = signalsStatsSchema.parse(await signalsStats(db, nNow));
    expect(stats.aCounts.find((c) => c.sCounter === "visit")).toEqual({ sCounter: "visit", n7: 2, nBefore: 5 });
    expect(stats.aErrors).toEqual([
      { sArea: "sync", nCode: 42, n7: 3, nBefore: 4, sFirstVersion: "2026-12-10 0000001", aWhere: ["Chrome, Android", "Safari, iOS"] },
      { sArea: "ui", nCode: 7, n7: 0, nBefore: 9, sFirstVersion: "2026-11-30 0000000", aWhere: ["Chrome, Android"] },
    ]);
  });

  it("keeps the last place of an uncaught error", async () => {
    const db = (await testDb()).db as unknown as Db;
    const nNow = 1000 * N_DAY + 1;
    const error = { area: "app" as const, code: 1, n: 1 };
    await recordSignals(db, report({ errors: [{ ...error, place: "TypeError a.js:1:2" }] }), nNow);
    await recordSignals(db, report({ errors: [{ ...error, place: "TypeError b.js:1:2" }] }), nNow);
    await recordSignals(db, report({ errors: [error] }), nNow);
    expect((await signalsStats(db, nNow)).aErrors).toMatchObject([{ n7: 3, sPlace: "TypeError b.js:1:2" }]);
  });

  it("deletes days older than the keep time now and then", async () => {
    const db = (await testDb()).db as unknown as Db;
    const counts = [{ counter: "visit" as const, n: 1 }];
    await recordSignals(db, report({ counts }), 5);
    const nNow = (N_SIGNALS_KEEP_DAYS + 1) * N_DAY;
    await recordSignals(db, report({ counts }), nNow);
    expect((await db.select().from(schema.signals)).map((r) => r.day)).toEqual([N_SIGNALS_KEEP_DAYS + 1]);
  });
});
