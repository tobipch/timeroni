import { drizzle } from "drizzle-orm/mysql2";
import { createPool } from "mysql2/promise";
import { databaseUrl } from "@/lib/server/env";
import * as schema from "./schema";
import type { Db } from "@/lib/server/sync";

let db: Db | null = null;

/**
 * Strict mode on every connection, whatever the server's default (shared hosting may have none): a value that
 * does not fit is an error, never silently cut. No ANSI modes, so `||` is never string concatenation.
 */
export const S_SQL_MODE = "set session sql_mode = 'STRICT_ALL_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'";

/** Pool options shared by the app, the migration script and the tests. */
export const POOL_OPTIONS = { charset: "utf8mb4", supportBigNumbers: true, timezone: "Z" } as const;

/**
 * One small connection pool per server instance, created on first use (not at build time). Hostpoint's
 * shared MariaDB has a small connection budget, so each instance keeps at most 3. TLS is used when the
 * server offers it (Hostpoint does); its certificate is not checked, as in algfolded.
 */
export function getDb(): Db {
  if (db) return db;
  const sUrl = databaseUrl();
  if (!sUrl) throw new Error("MARIADB_URL is not set (mysql://...).");
  const pool = createPool({ uri: sUrl, connectionLimit: 3, ...POOL_OPTIONS, ...(isLocalUrl(sUrl) ? {} : { ssl: { rejectUnauthorized: false } }) });
  pool.pool.on("connection", (connection) => {
    connection.query(S_SQL_MODE);
  });
  db = drizzle(pool, { schema, mode: "default" });
  return db;
}

/** A database on this machine (tests, CI service container) has no TLS. */
function isLocalUrl(sUrl: string): boolean {
  return /@(localhost|127\.0\.0\.1)(:|\/)/.test(sUrl);
}
