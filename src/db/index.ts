import fs from "node:fs";
import path from "node:path";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

const LOCAL_BOOTSTRAP_FILE = path.join(process.cwd(), ".local-db.json");

interface GlobalNeonCache {
  url: string | null;
  sql: NeonQueryFunction<false, false> | null;
  db: NeonHttpDatabase<typeof schema> | null;
  lastWarmupAt: number;
}

const gDb = globalThis as unknown as { __inspireNeonCache?: GlobalNeonCache };
if (!gDb.__inspireNeonCache) {
  gDb.__inspireNeonCache = { url: null, sql: null, db: null, lastWarmupAt: 0 };
}
const dbCache = gDb.__inspireNeonCache;

export function invalidateDbClientCache(): void {
  dbCache.url = null;
  dbCache.sql = null;
  dbCache.db = null;
}

export function resolveDatabaseUrl(): string | null {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  try {
    if (fs.existsSync(LOCAL_BOOTSTRAP_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_BOOTSTRAP_FILE, "utf8")) as {
        databaseUrl?: string;
      };
      return parsed.databaseUrl ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function getSql() {
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new Error("DATABASE_NOT_CONFIGURED");
  }
  if (dbCache.sql && dbCache.url === url) {
    return dbCache.sql;
  }
  dbCache.url = url;
  dbCache.sql = neon(url);
  dbCache.db = drizzle(dbCache.sql, { schema });
  return dbCache.sql;
}

export function getDb(): NeonHttpDatabase<typeof schema> {
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new Error("DATABASE_NOT_CONFIGURED");
  }
  if (dbCache.db && dbCache.url === url) {
    return dbCache.db;
  }
  getSql();
  return dbCache.db!;
}

/**
 * Throttled pre-warm (max once per 15 minutes) so Neon Free sleeps peacefully
 * when idle and never wastes monthly compute hours.
 */
export async function warmUpNeon(): Promise<{ ready: boolean; configured: boolean }> {
  const url = resolveDatabaseUrl();
  if (!url) {
    return { ready: false, configured: false };
  }
  const now = Date.now();
  if (now - dbCache.lastWarmupAt < 15 * 60 * 1000) {
    return { ready: true, configured: true };
  }
  try {
    const sql = getSql();
    await sql`SELECT 1`;
    dbCache.lastWarmupAt = now;
    return { ready: true, configured: true };
  } catch {
    return { ready: false, configured: true };
  }
}
