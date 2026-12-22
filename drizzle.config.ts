import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "mysql",
  schema: "./lib/server/db/schema.ts",
  out: "./drizzle",
});
