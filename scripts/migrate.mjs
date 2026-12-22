// Applies the database migrations in ./drizzle to the MariaDB in MARIADB_URL, else DATABASE_URL (run before `next build`;
// same choice as lib/server/env.ts). Without them (local builds, CI) there is no database to migrate: nothing happens.
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createConnection } from "mysql2/promise";

const sUrl = process.env.MARIADB_URL || process.env.DATABASE_URL;
if (!sUrl) {
  console.log("migrate: no database URL is set, skipping.");
} else if (!sUrl.startsWith("mysql://")) {
  // Only the old Neon URL is there: fail the build, so the running deployment stays live.
  throw new Error("migrate: the database URL is not a mysql:// URL. Set MARIADB_URL.");
} else {
  // Local databases (tests, CI) have no TLS; Hostpoint does (certificate not checked, as in lib/server/db/client.ts).
  const bLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(sUrl);
  const connection = await createConnection({ uri: sUrl, charset: "utf8mb4", ...(bLocal ? {} : { ssl: { rejectUnauthorized: false } }) });
  try {
    await connection.query("set session sql_mode = 'STRICT_ALL_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
    await migrate(drizzle(connection), { migrationsFolder: "drizzle" });
    console.log("migrate: database is up to date.");
  } finally {
    await connection.end();
  }
}
