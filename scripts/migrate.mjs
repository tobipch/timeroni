// Applies the database migrations in ./drizzle to the MariaDB in DATABASE_URL (run before `next build`).
// Without DATABASE_URL (local builds, CI) there is no database to migrate: nothing happens.
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createConnection } from "mysql2/promise";

const sUrl = process.env.DATABASE_URL;
if (!sUrl) {
  console.log("migrate: DATABASE_URL is not set, skipping.");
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
