import "server-only";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { getEnv } from "./env";
import {
  resolveTelegramConfigForStore,
  sendTelegramDocument,
} from "./telegram.service";

export interface BackupResult {
  ok: boolean;
  filename?: string;
  sizeBytes?: number;
  method?: "sqlite-vacuum" | "sql-dump";
  error?: string;
}

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value instanceof Uint8Array) {
    const hex = Array.from(value, (b) => b.toString(16).padStart(2, "0")).join("");
    return `X'${hex}'`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

function resolveLocalSqliteFile(): string | null {
  if (process.env.RUNTIME_MODE === "cloudflare") return null;
  const raw = (process.env.DATABASE_URL || "file:./data/payments.db").trim();
  if (raw === ":memory:" || raw.startsWith("libsql:") || raw.startsWith("http")) {
    return null;
  }
  const clean = raw.startsWith("file:") ? raw.slice("file:".length) : raw;
  return clean ? path.resolve(clean) : null;
}

async function resolveBackupTelegramTarget(preferredStoreId?: string) {
  // 1) Try preferred store or global env
  const direct = await resolveTelegramConfigForStore(preferredStoreId);
  if (direct) return direct;

  // 2) Fallback: check default store or any store with Telegram configured
  const db = await getDb();
  const allStores = await db.query.stores.findMany();
  const ordered = [
    ...allStores.filter((s) => s.isDefault),
    ...allStores.filter((s) => !s.isDefault),
  ];
  for (const s of ordered) {
    const cfg = await resolveTelegramConfigForStore(s.id);
    if (cfg) return cfg;
  }
  return null;
}

export async function runDatabaseBackupToTelegram(options?: {
  storeId?: string;
  trigger?: "manual" | "cron" | "auto";
}): Promise<BackupResult> {
  const tg = await resolveBackupTelegramTarget(options?.storeId);
  if (!tg) {
    return {
      ok: false,
      error:
        "Telegram no está configurado. Agrega TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID en .env o configúralo en Tienda & Marca.",
    };
  }

  // Ensure DB & migrations are initialized
  await getDb();

  const appName = (await getEnv("APP_NAME")) || "Payments";
  const stamp = new Date()
    .toISOString()
    .slice(0, 16)
    .replace("T", "_")
    .replace(":", "-");
  const triggerLabel = options?.trigger || "manual";

  const localDbPath = resolveLocalSqliteFile();

  // Preferred path in Docker/Node: atomic SQLite VACUUM INTO snapshot (WAL-safe)
  if (localDbPath && fs.existsSync(localDbPath)) {
    const tmpFile = path.join(
      os.tmpdir(),
      `payments_backup_${stamp}_${crypto.randomUUID().slice(0, 8)}.db`,
    );
    const client = createClient({ url: `file:${localDbPath}` });
    try {
      const safePath = tmpFile.replace(/'/g, "''");
      await client.execute(`VACUUM INTO '${safePath}';`);
      const buf = fs.readFileSync(tmpFile);
      const filename = `payments_db_${stamp}.db`;
      const sizeKb = (buf.byteLength / 1024).toFixed(1);

      const upload = await sendTelegramDocument(tg.botToken, tg.chatId, {
        filename,
        bytes: new Uint8Array(buf),
        mimeType: "application/vnd.sqlite3",
        caption: `🗄️ Backup SQLite — ${appName}\nModo: ${triggerLabel} | Tamaño: ${sizeKb} KB\nFecha: ${new Date().toISOString()}`,
      });

      if (!upload.ok) {
        return {
          ok: false,
          error: upload.error || "Telegram rechazó el archivo de respaldo.",
        };
      }
      return {
        ok: true,
        filename,
        sizeBytes: buf.byteLength,
        method: "sqlite-vacuum",
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Error creando snapshot SQLite.",
      };
    } finally {
      client.close();
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        // ignore cleanup error
      }
    }
  }

  // Portable fallback for remote Turso / LibSQL: SQL text dump
  const dbUrl = (process.env.DATABASE_URL || "").trim();
  if (!dbUrl) {
    return { ok: false, error: "DATABASE_URL no disponible para backup." };
  }

  const client = createClient({
    url: dbUrl,
    authToken: process.env.DATABASE_AUTH_TOKEN?.trim() || undefined,
  });
  try {
    const tablesRes = await client.execute(
      `SELECT name, sql FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name`,
    );
    const lines = [`-- ${appName} SQL Backup (${new Date().toISOString()})`, ""];
    let totalRows = 0;

    for (const row of tablesRes.rows) {
      const name = String(row.name || "");
      const ddl = String(row.sql || "");
      if (!name || !ddl) continue;
      lines.push(
        `${ddl.replace(/^CREATE TABLE\s+(?!IF NOT EXISTS)/i, "CREATE TABLE IF NOT EXISTS ")};`,
      );
      const safeName = `"${name.replace(/"/g, '""')}"`;
      const dataRes = await client.execute(`SELECT * FROM ${safeName}`);
      totalRows += dataRes.rows.length;
      const cols = dataRes.columns.map((c) => `"${c.replace(/"/g, '""')}"`).join(", ");
      for (const r of dataRes.rows) {
        const vals = dataRes.columns.map((c) => sqlLiteral(r[c])).join(", ");
        lines.push(`INSERT OR REPLACE INTO ${safeName} (${cols}) VALUES (${vals});`);
      }
      lines.push("");
    }

    const bytes = new TextEncoder().encode(lines.join("\n"));
    const filename = `payments_sql_${stamp}.sql`;
    const upload = await sendTelegramDocument(tg.botToken, tg.chatId, {
      filename,
      bytes,
      mimeType: "application/sql",
      caption: `🗄️ Backup SQL — ${appName}\nModo: ${triggerLabel} | Tablas: ${tablesRes.rows.length} | Registros: ${totalRows}`,
    });

    if (!upload.ok) {
      return {
        ok: false,
        error: upload.error || "Telegram rechazó el backup SQL.",
      };
    }

    return {
      ok: true,
      filename,
      sizeBytes: bytes.byteLength,
      method: "sql-dump",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error generando backup SQL.",
    };
  } finally {
    client.close();
  }
}

export async function hasBackupStoreOwner(userId: string): Promise<string | undefined> {
  const db = await getDb();
  const s = await db.query.stores.findFirst({ where: eq(stores.ownerId, userId) });
  return s?.id;
}
