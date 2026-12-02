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
