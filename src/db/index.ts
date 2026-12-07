import "server-only";

import fs from "node:fs";
import path from "node:path";
import { createClient, type Client as LibSqlClient } from "@libsql/client";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle as drizzleD1 } from "drizzle-orm/d1";
import {
  drizzle as drizzleLibsql,
  type LibSQLDatabase,
} from "drizzle-orm/libsql";
import * as schema from "./schema";

export type AppDatabase = LibSQLDatabase<typeof schema>;
export type RuntimeDbMode = "cloudflare-d1" | "node-sqlite";

let cachedLibsqlClient: LibSqlClient | null = null;
let cachedLibsqlDb: AppDatabase | null = null;
let migrationPromise: Promise<void> | null = null;

function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim();
  if (raw) {
    if (
      raw.startsWith("file:") ||
      raw.startsWith("libsql:") ||
      raw.startsWith("https:") ||
      raw.startsWith("http:") ||
      raw === ":memory:"
    ) {
      return raw;
    }
    return `file:${raw}`;
  }
  return "file:./data/payments.db";
}

function ensureLocalSqliteDir(url: string): void {
  if (!url.startsWith("file:")) return;
  const filePath = url.slice("file:".length);
  if (!filePath || filePath === ":memory:") return;
  const dir = path.dirname(path.resolve(filePath));
  fs.mkdirSync(dir, { recursive: true });
}

function splitSqlStatements(sqlText: string): string[] {
  return sqlText
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) =>
      s
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter((s) => s.length > 0);
}

async function runNodeMigrations(client: LibSqlClient): Promise<void> {
  await client.execute("PRAGMA foreign_keys = ON;");
  if (resolveDatabaseUrl().startsWith("file:")) {
    await client.execute("PRAGMA journal_mode = WAL;");
  }

  await client.execute(`
    CREATE TABLE IF NOT EXISTS _payments_migrations (
      name TEXT PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRes = await client.execute(
    "SELECT name FROM _payments_migrations;",
  );
  const applied = new Set(appliedRes.rows.map((r) => String(r.name)));

  const migrationsDir = path.resolve(process.cwd(), "drizzle");
  if (!fs.existsSync(migrationsDir)) return;

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sqlText = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    const statements = splitSqlStatements(sqlText);
    for (const stmt of statements) {
      await client.execute(stmt);
    }
    await client.execute({
      sql: "INSERT INTO _payments_migrations (name, applied_at) VALUES (?, ?);",
      args: [file, new Date().toISOString()],
    });
  }
}

async function getCloudflareD1Binding(): Promise<D1Database | null> {
  if (process.env.RUNTIME_MODE !== "cloudflare") {
    return null;
  }
  try {
    const { env } = await getCloudflareContext({ async: true });
    if (env?.DB) return env.DB;
  } catch {
    // Running outside Cloudflare Workers (Docker / Node.js)
  }
  return null;
}

export async function getDb(): Promise<AppDatabase> {
  const d1 = await getCloudflareD1Binding();
  if (d1) {
    return drizzleD1(d1, { schema }) as unknown as AppDatabase;
  }

  if (!cachedLibsqlClient || !cachedLibsqlDb) {
    const url = resolveDatabaseUrl();
    ensureLocalSqliteDir(url);
    cachedLibsqlClient = createClient({
      url,
      authToken: process.env.DATABASE_AUTH_TOKEN?.trim() || undefined,
    });
    cachedLibsqlDb = drizzleLibsql(cachedLibsqlClient, { schema });
  }

  if (!migrationPromise) {
    migrationPromise = runNodeMigrations(cachedLibsqlClient).catch((err) => {
      migrationPromise = null;
      throw err;
    });
  }
  await migrationPromise;

  return cachedLibsqlDb;
}

export async function checkDbHealth(): Promise<{
  ok: boolean;
  mode: RuntimeDbMode;
}> {
  const d1 = await getCloudflareD1Binding();
  if (d1) {
    await d1.prepare("SELECT 1 AS ok").first();
    return { ok: true, mode: "cloudflare-d1" };
  }

  await getDb();
  if (!cachedLibsqlClient) {
    throw new Error("SQLite client is not initialized.");
  }
  await cachedLibsqlClient.execute("SELECT 1 AS ok;");
  return { ok: true, mode: "node-sqlite" };
}
