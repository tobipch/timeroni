import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createConnection, createPool, type Pool } from "mysql2/promise";
import { afterAll } from "vitest";
import { POOL_OPTIONS, S_SQL_MODE } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";

/**
 * Server tests run against a real MariaDB (the production database is MariaDB 10.11 on Hostpoint): locally
 * `apt install mariadb-server`, in CI a service container. TEST_DATABASE_URL points at the server (without a
 * database name); every call gets its own fresh database, dropped after the test file.
 */
const S_SERVER_URL = process.env.TEST_DATABASE_URL ?? "mysql://test:test@127.0.0.1:3306";

const aCreated: { sName: string; pool: Pool }[] = [];

afterAll(async () => {
  const admin = await createConnection({ uri: S_SERVER_URL });
  for (const { sName, pool } of aCreated.splice(0)) {
    await pool.end();
    await admin.query(`drop database if exists \`${sName}\``);
  }
  await admin.end();
});

/** A fresh, migrated database; `pool` for raw SQL in tests. */
export async function testDb(): Promise<{ db: Db; pool: Pool }> {
  const sName = `timeroni_test_${randomBytes(6).toString("hex")}`;
  const admin = await createConnection({ uri: S_SERVER_URL });
  await admin.query(`create database \`${sName}\` character set utf8mb4 collate utf8mb4_bin`);
  await admin.end();
  const pool = createPool({ uri: `${S_SERVER_URL}/${sName}`, connectionLimit: 5, ...POOL_OPTIONS });
  pool.pool.on("connection", (connection) => {
    connection.query(S_SQL_MODE);
  });
  aCreated.push({ sName, pool });
  const db = drizzle(pool, { schema, mode: "default" });
  await migrate(db, { migrationsFolder: "drizzle" });
  return { db, pool };
}
