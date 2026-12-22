/** Server-only configuration (Vercel environment variables). Never imported by client code. */

export function databaseUrl(): string | null {
  return process.env.DATABASE_URL ?? null;
}

/** Login and sync need the WCA OAuth app, a session secret and the database. */
export function isSyncConfigured(): boolean {
  return Boolean(process.env.AUTH_WCA_ID && process.env.AUTH_WCA_SECRET && process.env.AUTH_SECRET && process.env.DATABASE_URL);
}

/** Manchester Prestige rooms need only the database (no sign-in). */
export function isPrestigeConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Maintenance switch for a database move (Vercel variable SYNC_PAUSED=1; docs/sync.md): sync and the rooms
 * answer 503 and nothing is written to the database. Devices keep their changes in the outbox and retry.
 */
export function isDbPaused(): boolean {
  return process.env.SYNC_PAUSED === "1";
}
