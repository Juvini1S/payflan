import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { webhookEndpoints } from "@/db/schema";
import { decryptWithSecret, hmacSha256Hex } from "./crypto";
import { requireEnv } from "./env";
import { validateWebhookTargetUrl } from "./url-safety";
import {
  parseWebhookPresetsPayload,
  type WebhookCatalogProvider,
} from "./webhook-presets";

const CACHE_TTL_MS = 30_000;
const presetCache = new Map<
  string,
  { expiresAt: number; providers: WebhookCatalogProvider[] }
>();

export function invalidateStoreWebhookPresetsCache(storeId: string): void {
  for (const key of presetCache.keys()) {
    if (key.startsWith(`${storeId}:`)) {
      presetCache.delete(key);
    }
  }
}

/**
 * Discovers product catalog presets exposed by active outbound webhooks.
 * Protocol:
 *   GET <webhookUrl>?discover=presets&currency=<CUR>
 *   Headers:
 *     X-Payments-Discover: presets
 *     X-Payments-Store: <storeId>
 *     X-Payments-Signature: t=<unix_ts>,v1=<hmac_sha256(`${ts}.discover:presets`, signingSecret)>
 *
 * Non-supporting webhooks simply return 404/405 and are silently skipped.
 */
export async function discoverStoreWebhookPresets(
  storeId: string,
  preferredCurrency = "GTQ",
): Promise<WebhookCatalogProvider[]> {
  const cur = preferredCurrency.trim().toUpperCase() || "GTQ";
  const cacheKey = `${storeId}:${cur}`;
  const cached = presetCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.providers;
  }

  const db = await getDb();
  const endpoints = await db.query.webhookEndpoints.findMany({
    where: and(
      eq(webhookEndpoints.storeId, storeId),
      eq(webhookEndpoints.active, true),
    ),
  });

  if (endpoints.length === 0) {
    presetCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      providers: [],
    });
    return [];
  }

  const encSecret = await requireEnv("ENCRYPTION_KEY");
  const timestamp = Math.floor(Date.now() / 1000);

  const settled = await Promise.allSettled(
    endpoints.map(async (endpoint) => {
      const safe = validateWebhookTargetUrl(endpoint.url, {
        allowHttp: process.env.NODE_ENV !== "production",
      });
      if (!safe.valid || !safe.normalizedUrl) return null;

      const discoverUrl = new URL(safe.normalizedUrl);
      discoverUrl.searchParams.set("discover", "presets");
      discoverUrl.searchParams.set("currency", cur);

      const signingSecret = await decryptWithSecret(
        endpoint.secretEncrypted,
        encSecret,
      );
      const signature = await hmacSha256Hex(
        `${timestamp}.discover:presets`,
        signingSecret,
      );

      const res = await fetch(discoverUrl.toString(), {
        method: "GET",
        headers: {
          Accept: "application/json",
          "X-Payments-Discover": "presets",
          "X-Payments-Store": storeId,
          "X-Payments-Signature": `t=${timestamp},v1=${signature}`,
        },
        signal: AbortSignal.timeout(4_000),
      });

      if (!res.ok) {
        console.warn(
          `[Payments Presets] Discovery returned HTTP ${res.status} for ${endpoint.url}`,
        );
        return null;
      }
      const json: unknown = await res.json().catch(() => null);
      const parsed = parseWebhookPresetsPayload(json, endpoint.id);
      if (!parsed) {
        console.warn(
          `[Payments Presets] Invalid presets JSON payload from ${endpoint.url}`,
        );
      }
      return parsed;
    }),
  );

  const providers: WebhookCatalogProvider[] = [];
  for (const item of settled) {
    if (item.status === "fulfilled" && item.value) {
      providers.push(item.value);
    }
  }

  // Only cache positive discoveries so updating a Worker secret takes effect immediately on refresh
  if (providers.length > 0) {
    presetCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      providers,
    });
  } else {
    presetCache.delete(cacheKey);
  }
  return providers;
}
