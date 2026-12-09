import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "drizzle-kit";

function getBootstrapUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const localFile = path.join(process.cwd(), ".local-db.json");
  if (fs.existsSync(localFile)) {
    const data = JSON.parse(fs.readFileSync(localFile, "utf8")) as { databaseUrl?: string };
    if (data.databaseUrl) return data.databaseUrl;
  }
  return "";
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: getBootstrapUrl(),
  },
});
