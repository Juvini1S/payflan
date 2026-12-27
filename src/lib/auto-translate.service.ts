import "server-only";

import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { translationCache } from "@/db/schema";
import { sha256Hex } from "./crypto";
import { getEnv } from "./env";
import {
  localizeBilingualText,
  parseGtxTranslatePayload,
  type AppLocale,
} from "./i18n";

// Short negative-cache cooldown if upstream translation service is unreachable
let upstreamCooldownUntilMs = 0;

// Fast in-memory hot cache on top of persistent SQLite `translation_cache`
const memCache = new Map<string, string>();
const MAX_MEM_CACHE = 500;

function setMemCache(key: string, value: string): void {
  if (memCache.size >= MAX_MEM_CACHE) {
    const firstKey = memCache.keys().next().value;
    if (firstKey) memCache.delete(firstKey);
  }
  memCache.set(key, value);
}

async function fetchFreeTranslation(
  text: string,
  targetLocale: AppLocale,
): Promise<{ translatedText: string; sourceLocale: string | null } | null> {
  if (Date.now() < upstreamCooldownUntilMs) return null;

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLocale)}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) {
      if (res.status === 429 || res.status >= 500) {
        upstreamCooldownUntilMs = Date.now() + 5 * 60_000;
      }
      return null;
    }
    const json = (await res.json()) as unknown;
    return parseGtxTranslatePayload(json);
  } catch {
    upstreamCooldownUntilMs = Date.now() + 2 * 60_000;
    return null;
  }
}

/**
 * Translates an array of merchant-authored strings (store/product descriptions,
 * variant labels, order bump copy) into `targetLocale` with persistent SQLite caching:
 * - Explicit `---es---` bilingual strings always win with zero external calls.
 * - Already-cached strings return in <1ms from memory/SQLite.
 * - Uncached strings are translated once via free GTX endpoint (2.5s timeout) and cached permanently.
 * - Gracefully falls back to original text if offline, disabled (`DISABLE_AUTO_TRANSLATE=true`), or rate-limited.
 */
export async function autoTranslateMerchantTexts(
  texts: Array<string | null | undefined>,
  targetLocale: AppLocale,
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uniqueClean = Array.from(
    new Set(
      texts
        .map((t) => (t || "").trim())
        .filter((t) => t.length > 0),
    ),
  );
  if (uniqueClean.length === 0) return result;

  const disabled =
    String((await getEnv("DISABLE_AUTO_TRANSLATE")) || "")
      .trim()
      .toLowerCase() === "true";

  const needsLookup: Array<{ raw: string; key: string }> = [];

  for (const raw of uniqueClean) {
    // Explicit bilingual separator always takes precedence
    if (raw.includes("---es---")) {
      result.set(raw, localizeBilingualText(raw, targetLocale));
      continue;
    }
    // Skip very short tokens (codes/currencies) or huge payloads
    if (disabled || raw.length < 4 || raw.length > 2000) {
      result.set(raw, raw);
      continue;
    }
    const key = await sha256Hex(`v1:${targetLocale}:${raw}`);
    const memHit = memCache.get(key);
    if (memHit !== undefined) {
      result.set(raw, memHit);
      continue;
    }
    needsLookup.push({ raw, key });
  }

  if (needsLookup.length === 0) return result;

  try {
    const db = await getDb();
    const keys = needsLookup.map((item) => item.key);
    const cachedRows = await db.query.translationCache.findMany({
      where: inArray(translationCache.cacheKey, keys),
    });
    const dbHitMap = new Map(
      cachedRows.map((row) => [row.cacheKey, row.translatedText]),
    );

    const missing: Array<{ raw: string; key: string }> = [];
    for (const item of needsLookup) {
      const hit = dbHitMap.get(item.key);
      if (hit !== undefined) {
        setMemCache(item.key, hit);
        result.set(item.raw, hit);
      } else {
        missing.push(item);
      }
    }

    if (missing.length > 0) {
      // Translate missing merchant strings concurrently (capped to 8 per request)
      const batch = missing.slice(0, 8);
      const translatedList = await Promise.all(
        batch.map(async (item) => {
          const translated = await fetchFreeTranslation(item.raw, targetLocale);
          return { item, translated };
        }),
      );

      const now = new Date().toISOString();
      for (const { item, translated } of translatedList) {
        if (!translated) {
          result.set(item.raw, item.raw);
          continue;
        }
        const finalText =
          translated.sourceLocale === targetLocale
            ? item.raw
            : translated.translatedText;
        setMemCache(item.key, finalText);
        result.set(item.raw, finalText);
        await db
          .insert(translationCache)
          .values({
            cacheKey: item.key,
            targetLocale,
            sourceLocale: translated.sourceLocale,
            translatedText: finalText,
            createdAt: now,
          })
          .onConflictDoNothing()
          .catch(() => undefined);
      }

      for (const skipped of missing.slice(8)) {
        result.set(skipped.raw, skipped.raw);
      }
    }
  } catch {
    for (const item of needsLookup) {
      if (!result.has(item.raw)) result.set(item.raw, item.raw);
    }
  }

  return result;
}
