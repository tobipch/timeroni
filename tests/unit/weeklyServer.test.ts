import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/server/db/schema";
import { handleSync, upsertUser, type Db } from "@/lib/server/sync";
import type { WcaLookup } from "@/lib/server/wca";
import { decideWeekly, handleWeekly, weeklyAdminList, WeeklyRefused, type WeeklyDeps, type WeeklyUser } from "@/lib/server/weekly";
import { generateWeeklyScramble, weeklyScrambles } from "@/lib/server/weeklyScrambles";
import { weeklyRequestSchema, type WeeklyEventState, type WeeklyOverview, type WeeklyRequest } from "@/lib/weekly/protocol";
import { A_WEEKLY_EVENTS, N_FMC_SEND_MS, N_WEEK_GRACE_MS, weekEndMs, weekStartMs, type WeeklyEventId } from "@/lib/weekly/rules";
import { testDb } from "./testDb";

const N_WEEK = 20261221;
const N_START = weekStartMs(N_WEEK) + 3_600_000;
const N_MINUTE = 60_000;

const ANNA: WeeklyUser = { sId: "1", sWcaId: "2016ANNA01", bAdmin: false };
const BEN: WeeklyUser = { sId: "2", sWcaId: null, bAdmin: false };
const ADMIN: WeeklyUser = { sId: "3", sWcaId: "2010ADMI01", bAdmin: true };

const wca: WcaLookup = {
  worldRecord: (sEvent) => Promise.resolve(sEvent === "333" ? { nSingle: 300, nAverage: 400 } : { nSingle: null, nAverage: null }),
  personalRecord: (sWcaId) => Promise.resolve(sWcaId === ANNA.sWcaId ? { nSingle: 1000, nAverage: 1200 } : { nSingle: null, nAverage: null }),
};
let nMade = 0;
const deps: WeeklyDeps = { wca, generate: (event) => Promise.resolve(event === "333fm" ? "R U F" : `${event} scramble ${++nMade}`) };

let db: Db;
beforeAll(async () => {
  db = (await testDb()).db as unknown as Db;
  for (const [user, name] of [[ANNA, "Anna"], [BEN, "Ben"], [ADMIN, "Ada"]] as const) await upsertUser(db, { id: user.sId, wcaId: user.sWcaId, name, avatarUrl: null }, 1);
});

const send = (user: WeeklyUser, request: WeeklyRequest, nNow = N_START) => handleWeekly(db, deps, user, weeklyRequestSchema.parse(request), nNow);
const event = async (user: WeeklyUser, request: WeeklyRequest, nNow?: number) => (await send(user, request, nNow)) as WeeklyEventState;
const refused = async (promise: Promise<unknown>, sCode: string) => expect(promise).rejects.toSatisfy((e: unknown) => e instanceof WeeklyRefused && e.code === sCode);

/** Solves a whole timed event; one attempt per minute. */
async function solveAll(user: WeeklyUser, sEvent: WeeklyEventId, aTimes: readonly number[], nFrom = N_START): Promise<WeeklyEventState> {
  let state: WeeklyEventState | null = null;
  for (const [i, nTimeMs] of aTimes.entries()) {
    const n = i + 1;
    const base = { week: N_WEEK, event: sEvent, n } as const;
    await send(user, { action: "start", ...base }, nFrom + n * N_MINUTE);
    state = await event(user, { action: "result", ...base, nTimeMs, penalty: nTimeMs === 0 ? "dnf" : "none" }, nFrom + n * N_MINUTE + nTimeMs + 5000);
  }
  if (!state) throw new Error("no attempts");
  return state;
}

describe("Weekly Competition server", () => {
  it("shows a scramble only once an attempt starts, the same one to everybody", async () => {
    const before = await event(ANNA, { action: "event", week: N_WEEK, event: "222" });
    expect(before).toMatchObject({ aAttempts: [], open: null, aRanking: null, sValue: null });
    const start = { action: "start", week: N_WEEK, event: "222", n: 1 } as const;
    const anna = await event(ANNA, start);
    const ben = await event(BEN, start);
    expect(anna.open?.aScrambles).toHaveLength(1);
    expect(ben.open?.aScrambles).toEqual(anna.open?.aScrambles);
    // Asked again (a lost answer, another device of the same person): the same attempt goes on.
    expect((await event(ANNA, start)).open).toEqual(anna.open);
    expect((await event(ANNA, { action: "event", week: N_WEEK, event: "222" })).open).toEqual(anna.open);
    // One attempt at a time, in order.
    await refused(send(ANNA, { ...start, n: 2 }), "changed");
    await refused(send(BEN, { ...start, n: 3 }), "changed");
  });

  it("starts one attempt when two devices ask at the same time", async () => {
    const start = { action: "start", week: N_WEEK, event: "clock", n: 1 } as const;
    const [a, b] = await Promise.all([event(ANNA, start), event(ANNA, start)]);
    expect(a.open).toEqual(b.open);
    await refused(send(ANNA, { action: "result", week: N_WEEK, event: "clock", n: 2, nTimeMs: 5000, penalty: "none" }, N_START + N_MINUTE), "changed");
    expect(await event(ANNA, { action: "result", week: N_WEEK, event: "clock", n: 1, nTimeMs: 0, penalty: "dnf" })).toMatchObject({ aAttempts: ["DNF"], open: null });
  });

  it("keeps the ranking hidden until the last own solve, then shows everyone's single solves", async () => {
    const ben = await solveAll(BEN, "333", [14_000, 15_000, 16_000, 0, 13_000]);
    expect(ben).toMatchObject({ sValue: "15.00", status: "ok" });
    expect(ben.aRanking).toEqual([{ nPlace: 1, sName: "Ben", sWcaId: null, sValue: "15.00", aAttempts: ["14.00", "15.00", "16.00", "(DNF)", "(13.00)"], bMe: true }]);
    const four = await solveAll(ANNA, "333", [11_000, 12_000, 13_000, 12_500]);
    expect(four).toMatchObject({ aRanking: null, sValue: null });
    const list = (await send(ANNA, { action: "list" })) as WeeklyOverview;
    expect(list.events.find((e) => e.event === "333")).toEqual({ event: "333", nDone: 4, nPlace: null, status: "ok", sWinner: null });
    const start = { week: N_WEEK, event: "333", n: 5 } as const;
    await send(ANNA, { action: "start", ...start }, N_START + 10 * N_MINUTE);
    const done = await event(ANNA, { action: "result", ...start, nTimeMs: 8500, penalty: "plus2" }, N_START + 11 * N_MINUTE);
    expect(done.aRanking?.map((row) => [row.nPlace, row.sName, row.sValue, row.bMe])).toEqual([[1, "Anna", "11.83", true], [2, "Ben", "15.00", false]]);
    expect(done.aRanking?.[0]?.aAttempts[4]).toBe("(10.50+)");
    // The answer got lost: sent again, nothing changes.
    expect((await event(ANNA, { action: "result", ...start, nTimeMs: 8000, penalty: "none" }, N_START + 11 * N_MINUTE)).sValue).toBe("11.83");
    // Only admins see account ids.
    const admin = await solveAll(ADMIN, "333", [20_000, 20_000, 20_000, 20_000, 20_000]);
    expect(admin.aRanking?.map((row) => row.sUserId)).toEqual(["1", "2", "3"]);
  });

  it("refuses impossible times and singles faster than the world record", async () => {
    const start = { week: N_WEEK, event: "333", n: 1 } as const;
    const user: WeeklyUser = { sId: "4", sWcaId: null, bAdmin: false };
    await upsertUser(db, { id: "4", wcaId: null, name: "Cleo", avatarUrl: null }, 1);
    await send(user, { action: "start", ...start });
    const result = { action: "result", ...start, penalty: "none" } as const;
    await refused(send(user, { ...result, nTimeMs: 30_000 }, N_START + 10_000), "impossible");
    await refused(send(user, { ...result, nTimeMs: 2990 }, N_START + N_MINUTE), "record");
    // It can be corrected (a typing error).
    expect(await event(user, { ...result, nTimeMs: 12_990 }, N_START + N_MINUTE)).toMatchObject({ aAttempts: ["12.99"], open: null });
  });

  it("holds unrealistic results back until an admin decides", async () => {
    // Anna's official average is 12.00, so 7.00 has to wait; Ben is unknown and under twice the world record.
    const anna = await solveAll(ANNA, "333oh", [7000, 7000, 7000, 7000, 7000]);
    expect(anna).toMatchObject({ status: "review", sOfficial: "12.00", sValue: "7.00", aRanking: [] });
    const { aItems } = await weeklyAdminList(db);
    expect(aItems).toEqual([{ nWeek: N_WEEK, event: "333oh", sUserId: "1", sName: "Anna", sWcaId: "2016ANNA01", status: "review", sValue: "7.00", aAttempts: Array(5).fill("7.00"), sOfficial: "12.00", sUsual: null }]);
    const decide = (action: "approve" | "remove") => decideWeekly(db, { nWeek: N_WEEK, event: "333oh", sUserId: "1", action });
    const look = () => event(ANNA, { action: "event", week: N_WEEK, event: "333oh" });
    await decide("approve");
    expect(await look()).toMatchObject({ status: "ok", aRanking: [{ sName: "Anna" }] });
    expect((await weeklyAdminList(db)).aItems).toEqual([]);
    await decide("remove");
    expect(await look()).toMatchObject({ status: "removed", aRanking: [] });
  });

  it("knows somebody's usual times from their synced solves", async () => {
    const sSession = "018f0000-0000-7000-8000-000000000001";
    const solve = (i: number) => {
      const id = `018f0000-0000-7000-8000-0000000001${String(i).padStart(2, "0")}`;
      const data = { id, sessionId: sSession, timeMs: 8000 + i, penalty: "none", scramble: "R U", event: "333oh", createdAt: 1000 + i, updatedAt: 1000 + i, deleted: false };
      return { kind: "solve" as const, id, updatedAt: 1000 + i, deleted: false, data };
    };
    const sync = await handleSync(db, "2", { v: 2, lastRev: 0, records: Array.from({ length: 12 }, (_, i) => solve(i)) });
    expect(sync.nInvalid).toBe(0);
    // Ben: 7.00 with usual 8.00 is fine.
    expect(await solveAll(BEN, "333oh", [7000, 7000, 7000, 7000, 7000])).toMatchObject({ status: "ok", sValue: "7.00" });
    const [entry] = (await db.select().from(schema.wcEntries)).filter((e) => e.userId === "2" && e.event === "333oh");
    expect(entry).toMatchObject({ official: null, usual: 800 });
  });

  it("counts the moves of an FMC solution itself", async () => {
    const start = { week: N_WEEK, event: "333fm", n: 1 } as const;
    await send(ANNA, { action: "start", ...start });
    const result = { action: "result", ...start, nTimeMs: 0, penalty: "none" } as const;
    await refused(send(ANNA, { ...result, sSolution: "R U F" }), "solution");
    await refused(send(ANNA, result), "solution");
    expect((await event(ANNA, { ...result, sSolution: "F' U' R'" }, N_START + N_MINUTE)).aAttempts).toEqual(["3"]);
    // Too late: DNF.
    await send(ANNA, { action: "start", ...start, n: 2 });
    expect((await event(ANNA, { ...result, n: 2, sSolution: "F' U' R'" }, N_START + N_FMC_SEND_MS + 1)).aAttempts).toEqual(["3", "DNF"]);
  });

  it("gives every MultiBLD attempt the first cubes of the same list", async () => {
    const start = { week: N_WEEK, event: "333mbf", n: 1 } as const;
    const anna = await event(ANNA, { action: "start", ...start, nCubes: 3 });
    const ben = await event(BEN, { action: "start", ...start, nCubes: 5 });
    expect(anna.open?.aScrambles).toHaveLength(3);
    expect(ben.open?.aScrambles?.slice(0, 3)).toEqual(anna.open?.aScrambles);
    await refused(send(ANNA, { action: "start", ...start, n: 2 }), "failed");
    const result = { action: "result", ...start, penalty: "none" } as const;
    await refused(send(ANNA, { ...result, nTimeMs: 600_000, nSolved: 4 }, N_START + 20 * N_MINUTE), "impossible");
    expect((await event(ANNA, { ...result, nTimeMs: 600_000, nSolved: 3 }, N_START + 20 * N_MINUTE)).sValue).toBe("3/3 10:00");
  });

  it("opens every ranking when the week is over and takes late results of started attempts for a while", async () => {
    const nEnd = weekEndMs(N_WEEK);
    const start = { week: N_WEEK, event: "skewb", n: 1 } as const;
    await send(ANNA, { action: "start", ...start }, nEnd - N_MINUTE);
    expect((await event(ANNA, { action: "result", ...start, nTimeMs: 9000, penalty: "none" }, nEnd + N_MINUTE)).aAttempts).toEqual(["9.00"]);
    await refused(send(ANNA, { action: "start", ...start, n: 2 }, nEnd), "over");
    await refused(send(ANNA, { action: "result", ...start, nTimeMs: 9000, penalty: "none" }, nEnd + N_WEEK_GRACE_MS), "over");
    // Started, but never finished: during the grace time it can still be sent, then the ranking takes its place.
    await send(BEN, { action: "start", ...start }, nEnd - N_MINUTE);
    const look = (nNow: number) => event(BEN, { action: "event", week: N_WEEK, event: "skewb" }, nNow);
    expect((await look(nEnd + N_WEEK_GRACE_MS - 1)).open).toMatchObject({ n: 1 });
    expect(await look(nEnd + N_WEEK_GRACE_MS)).toMatchObject({ open: null, aRanking: [{ sName: "Anna" }] });
    const list = (await send(BEN, { action: "list", week: N_WEEK }, nEnd)) as WeeklyOverview;
    expect(list.events.find((e) => e.event === "333")).toMatchObject({ nPlace: 2, sWinner: "Anna" });
    // One solve of five is a DNF average, but it is listed.
    expect((await event(BEN, { action: "event", week: N_WEEK, event: "skewb" }, nEnd)).aRanking).toMatchObject([{ sName: "Anna", sValue: "DNF" }]);
    await refused(send(BEN, { action: "list", week: 20261228 }, nEnd - 1), "over");
  });

  it("medals: own places of finished weeks, in events with enough people", async () => {
    const CAT: WeeklyUser = { sId: "31", sWcaId: null, bAdmin: false };
    const DAN: WeeklyUser = { sId: "32", sWcaId: null, bAdmin: false };
    for (const [user, name] of [[CAT, "Cat"], [DAN, "Dan"]] as const) await upsertUser(db, { id: user.sId, wcaId: null, name, avatarUrl: null }, 1);
    // 444: four people, 555: only two of them.
    for (const [i, user] of [CAT, ANNA, BEN, DAN].entries()) await solveAll(user, "444", [8, 8.1, 8.2, 8.3, 8.4].map((n) => (n + i) * 1000));
    for (const [i, user] of [CAT, ANNA].entries()) await solveAll(user, "555", [20, 20, 20, 20, 20].map((n) => (n + i) * 1000));
    const nOver = weekEndMs(N_WEEK) + N_WEEK_GRACE_MS;
    const medals = (user: WeeklyUser, nNow: number, since?: number) => send(user, { action: "medals", ...(since ? { since } : {}) }, nNow);
    expect(await medals(CAT, nOver - 1)).toEqual({ kind: "medals", aWeeks: [] });
    expect(await medals(CAT, nOver)).toEqual({ kind: "medals", aWeeks: [{ nWeek: N_WEEK, nTop3: 1, nWins: 1 }] });
    expect(await medals(DAN, nOver)).toEqual({ kind: "medals", aWeeks: [{ nWeek: N_WEEK, nTop3: 0, nWins: 0 }] });
    expect(await medals(CAT, nOver, 20261228)).toEqual({ kind: "medals", aWeeks: [] });
    expect(await medals({ sId: "99", sWcaId: null, bAdmin: false }, nOver)).toEqual({ kind: "medals", aWeeks: [] });
  });
});

describe("Weekly Competition scrambles", () => {
  it("are made once, also when two requests need them together, and again after a failure", async () => {
    const generate = vi.fn((sEvent: string) => Promise.resolve(`${sEvent} ${Math.random()}`));
    const [a, b] = await Promise.all([weeklyScrambles(db, N_WEEK, "pyram", 5, generate), weeklyScrambles(db, N_WEEK, "pyram", 5, generate)]);
    expect(a).toEqual(b);
    expect(generate).toHaveBeenCalledTimes(5);
    await expect(weeklyScrambles(db, N_WEEK, "sq1", 1, () => Promise.reject(new Error("no solver")))).rejects.toThrow("no solver");
    expect(await weeklyScrambles(db, N_WEEK, "sq1", 1, generate)).toHaveLength(1);
  });

  it("can be made for every event", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const sEvent of A_WEEKLY_EVENTS) expect((await generateWeeklyScramble(sEvent)).split(/\s+/).length, sEvent).toBeGreaterThan(6);
  }, 60_000);
});
