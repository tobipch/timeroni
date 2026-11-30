import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseUrl } from "@/lib/server/env";
import * as schema from "./schema";
import type { Db } from "@/lib/server/sync";

let db: Db | null = null;

/** One small connection pool per server instance, created on first use (not at build time). */
export function getDb(): Db {
  if (db) return db;
  const sUrl = databaseUrl();
  if (!sUrl) throw new Error("DATABASE_URL is not set.");
  // prepare: false works with pooled connections (PgBouncer, Neon's pooler).
  db = drizzle(postgres(sUrl, { max: 3, prepare: false }), { schema }) as unknown as Db;
  return db;
}
