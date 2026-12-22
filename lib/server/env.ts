/** Server-only configuration (Vercel environment variables). Never imported by client code. */

/**
 * MARIADB_URL (Production) or DATABASE_URL (tests). In Production DATABASE_URL belongs to the Neon integration and
 * still points to the old Postgres: a URL that is not mysql:// counts as "no database", never as a wrong one.
 */
export function databaseUrl(): string | null {
  const sUrl = process.env.MARIADB_URL || process.env.DATABASE_URL;
  return sUrl?.startsWith("mysql://") ? sUrl : null;
}

/** Login and sync need the WCA OAuth app, a session secret and the database. */
export function isSyncConfigured(): boolean {
  return Boolean(process.env.AUTH_WCA_ID && process.env.AUTH_WCA_SECRET && process.env.AUTH_SECRET && databaseUrl());
}

/** Manchester Prestige rooms need only the database (no sign-in). */
export function isPrestigeConfigured(): boolean {
  return databaseUrl() !== null;
}

/**
 * Maintenance switch for a database move (Vercel variable SYNC_PAUSED=1; docs/sync.md): sync and the rooms
 * answer 503 and nothing is written to the database. Devices keep their changes in the outbox and retry.
 */
export function isDbPaused(): boolean {
  return process.env.SYNC_PAUSED === "1";
}
