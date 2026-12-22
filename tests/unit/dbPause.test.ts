import { afterEach, describe, expect, it, vi } from "vitest";
import { isDbPaused } from "@/lib/server/env";
import { postRoom } from "@/lib/server/roomRoute";
import { mpRequestSchema } from "@/lib/prestige/protocol";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("maintenance switch SYNC_PAUSED (database move)", () => {
  it("is on only for the value 1", () => {
    vi.stubEnv("SYNC_PAUSED", "");
    expect(isDbPaused()).toBe(false);
    vi.stubEnv("SYNC_PAUSED", "1");
    expect(isDbPaused()).toBe(true);
  });

  it("makes the rooms answer 503 without touching the database", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://nobody@db.invalid/none");
    vi.stubEnv("SYNC_PAUSED", "1");
    const handle = vi.fn();
    const response = await postRoom(new Request("https://x/api/prestige", { method: "POST", body: "{}" }), { sTool: "mp", schema: mpRequestSchema, nBodyMaxBytes: 1000, nRateMax: 10, handle });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(handle).not.toHaveBeenCalled();
  });
});
