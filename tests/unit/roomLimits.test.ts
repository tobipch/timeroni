import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import { clientIpKey } from "@/lib/server/clientIp";
import * as schema from "@/lib/server/db/schema";
import { N_HOUR_MS, N_ROOM_CREATE_IP_MAX, N_ROOM_IP_RATE_MAX, takeRoomLimits } from "@/lib/server/roomLimits";
import { takeRateLimit, type Db } from "@/lib/server/sync";

async function serverDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}

const req = (headers: Record<string, string>) => new Request("https://x/api/prestige", { method: "POST", headers });

describe("clientIpKey", () => {
  it("hashes the first forwarded address (never the address itself), falls back to x-real-ip", () => {
    const sKey = clientIpKey(req({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }));
    expect(sKey).toHaveLength(22);
    expect(sKey).not.toContain("203");
    expect(clientIpKey(req({ "x-forwarded-for": "203.0.113.7" }))).toBe(sKey);
    expect(clientIpKey(req({ "x-real-ip": "203.0.113.7" }))).toBe(sKey);
    expect(clientIpKey(req({ "x-forwarded-for": "203.0.113.8" }))).not.toBe(sKey);
    expect(clientIpKey(req({}))).toBe(clientIpKey(req({})));
  });
});

describe("room limits", () => {
  it("made-up player ids do not help: requests per IP are limited", async () => {
    const db = await serverDb();
    for (let i = 0; i < N_ROOM_IP_RATE_MAX; i++) expect(await takeRoomLimits(db, "mp", "ip1", `pid${i}`, 150, false, 1000)).toBe(true);
    expect(await takeRoomLimits(db, "mp", "ip1", "fresh", 150, false, 1000)).toBe(false);
    // Another IP and the other tool have their own counters.
    expect(await takeRoomLimits(db, "mp", "ip2", "fresh", 150, false, 1000)).toBe(true);
    expect(await takeRoomLimits(db, "cb", "ip1", "fresh", 150, false, 1000)).toBe(true);
    // 600 sequential PGlite round trips: about 5 s on a CI runner, more than the default timeout.
  }, 30_000);

  it("allows N_ROOM_CREATE_IP_MAX new rooms per hour and IP, and keeps the per-player limit", async () => {
    const db = await serverDb();
    for (let i = 0; i < N_ROOM_CREATE_IP_MAX; i++) expect(await takeRoomLimits(db, "cb", "ip1", `pid${i}`, 150, true, i * 60_000)).toBe(true);
    expect(await takeRoomLimits(db, "cb", "ip1", "pidX", 150, true, 55 * 60_000)).toBe(false);
    expect(await takeRoomLimits(db, "cb", "ip1", "pidX", 150, false, 55 * 60_000)).toBe(true);
    expect(await takeRoomLimits(db, "cb", "ip1", "pidX", 150, true, N_HOUR_MS)).toBe(true);
    expect(await takeRoomLimits(db, "cb", "ip3", "p", 1, false, 2 * N_HOUR_MS)).toBe(true);
    expect(await takeRoomLimits(db, "cb", "ip3", "p", 1, false, 2 * N_HOUR_MS)).toBe(false);
  });

  it("creating a room clears rate limit rows older than two hours", async () => {
    const db = await serverDb();
    await takeRateLimit(db, "mp:old", 0);
    await takeRoomLimits(db, "mp", "ip1", "pid", 150, true, 3 * N_HOUR_MS);
    expect((await db.select().from(schema.rateLimits)).map((r) => r.userId).sort()).toEqual(["ipmp:ip1", "mp:pid", "newmp:ip1"]);
  });
});
