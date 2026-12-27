import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";

export type AppEnvKey =
  | keyof CloudflareEnv
  | "DATABASE_URL"
  | "DATABASE_AUTH_TOKEN"
  | "STORAGE_DIR"
  | "LICENSE_ISSUER_PRIVATE_KEY"
  | "PRO_LICENSE_API_URL"
  | "EXTERNAL_LICENSE_API_URL"
  | "EXTERNAL_LICENSE_ADMIN_TOKEN"
  | "GITHUB_ACCESS_TOKEN"
  | "R2_BUCKET"
  | "TELEGRAM_BOT_TOKEN"
  | "TELEGRAM_CHAT_ID"
  | "BACKUP_AUTO_ENABLED"
  | "BACKUP_INTERVAL_HOURS"
  | "EXPIRY_REMINDERS_ENABLED"
  | "EXPIRY_REMINDER_DAYS"
  | "CRON_SECRET"
  | "ALLOW_PUBLIC_SIGNUP"
  | "DEMO_MODE"
  | "CORS_ALLOWED_ORIGINS"
  | "SKIP_EMAIL_MX_CHECK"
  | "DISABLE_AUTO_TRANSLATE"
  | "PORT"
  | "NODE_ENV";

export async function getEnv(key: AppEnvKey): Promise<string | undefined> {
  if (process.env.RUNTIME_MODE === "cloudflare") {
    try {
      const { env } = await getCloudflareContext({ async: true });
      const value = (env as unknown as Record<string, unknown>)[key];
      if (typeof value === "string" && value.trim().length > 0) {
        return value.trim();
      }
    } catch {
      // Fallback to process.env
    }
  }
  const fallback = process.env[key];
  return fallback && fallback.trim().length > 0 ? fallback.trim() : undefined;
}

export async function requireEnv(key: AppEnvKey): Promise<string> {
  const value = await getEnv(key);
  if (!value) {
    throw new Error(`Missing required environment variable: ${String(key)}`);
  }
  return value;
}

export async function getAppUrl(fallbackRequestUrl?: string): Promise<string> {
  const configured = await getEnv("APP_URL");
  if (configured) return configured.replace(/\/+$/, "");
  if (fallbackRequestUrl) {
    const parsed = new URL(fallbackRequestUrl);
    return parsed.origin;
  }
  return "http://localhost:3000";
}
