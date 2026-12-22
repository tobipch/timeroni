import { afterEach, describe, expect, it, vi } from "vitest";
import { databaseUrl, isDbPaused, isPrestigeConfigured } from "@/lib/server/env";
import { postRoom } from "@/lib/server/roomRoute";
import { mpRequestSchema } from "@/lib/prestige/protocol";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("database URL", () => {
  it("takes MARIADB_URL before the Neon integration's DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", "postgres://neon.invalid/db");
    vi.stubEnv("MARIADB_URL", "mysql://maria.invalid/db");
    expect(databaseUrl()).toBe("mysql://maria.invalid/db");
  });

  it("never uses a Postgres URL: the server then counts as not set up", () => {
    vi.stubEnv("MARIADB_URL", "");
    vi.stubEnv("DATABASE_URL", "postgres://neon.invalid/db");
    expect(databaseUrl()).toBeNull();
    expect(isPrestigeConfigured()).toBe(false);
    vi.stubEnv("DATABASE_URL", "mysql://test.invalid/db");
    expect(databaseUrl()).toBe("mysql://test.invalid/db");
  });
});

describe("maintenance switch SYNC_PAUSED (database move)", () => {
  it("is on only for the value 1", () => {
    vi.stubEnv("SYNC_PAUSED", "");
    expect(isDbPaused()).toBe(false);
    vi.stubEnv("SYNC_PAUSED", "1");
    expect(isDbPaused()).toBe(true);
  });

  it("makes the rooms answer 503 without touching the database", async () => {
    vi.stubEnv("DATABASE_URL", "mysql://nobody@db.invalid/none");
    vi.stubEnv("SYNC_PAUSED", "1");
    const handle = vi.fn();
    const response = await postRoom(new Request("https://x/api/prestige", { method: "POST", body: "{}" }), { sTool: "mp", schema: mpRequestSchema, nBodyMaxBytes: 1000, nRateMax: 10, handle });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(handle).not.toHaveBeenCalled();
  });
});
