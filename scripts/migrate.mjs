// Applies the database migrations in ./drizzle (run before `next build`). Without DATABASE_URL
// (local builds, CI) there is no database to migrate: nothing happens.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const sUrl = process.env.DATABASE_URL;
if (!sUrl) {
  console.log("migrate: DATABASE_URL is not set, skipping.");
} else {
  const sql = postgres(sUrl, { max: 1, prepare: false, onnotice: () => undefined });
  try {
    await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
    console.log("migrate: database is up to date.");
  } finally {
    await sql.end();
  }
}
