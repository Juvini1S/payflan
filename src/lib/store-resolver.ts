import "server-only";

import { and, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { storeDomains, stores } from "@/db/schema";
import { hasPlatformProFeature } from "./platform-license.service";

export function normalizeHostname(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  return rawHost.split(",")[0].trim().split(":")[0].toLowerCase();
}

/**
 * Resolves the active store for an incoming storefront/checkout request:
 * 1. If Pro `custom_domains` is active and Host matches a verified custom domain -> that store.
 * 2. If an explicit `storeSlug` is provided -> that store.
 * 3. Otherwise -> default store.
 */
export async function resolveStoreForRequest(options: {
  host?: string | null;
  storeSlug?: string | null;
}) {
  const db = await getDb();
  const hostname = normalizeHostname(options.host);

  if (hostname && hostname !== "localhost" && hostname !== "127.0.0.1") {
    const domainsEnabled = await hasPlatformProFeature("custom_domains");
    if (domainsEnabled) {
      const domain = await db.query.storeDomains.findFirst({
        where: and(
          eq(storeDomains.hostname, hostname),
          isNotNull(storeDomains.verifiedAt),
        ),
      });
      if (domain) {
        const matchedStore = await db.query.stores.findFirst({
          where: eq(stores.id, domain.storeId),
        });
        if (matchedStore) return matchedStore;
      }
    }
  }

  if (options.storeSlug) {
    const bySlug = await db.query.stores.findFirst({
      where: eq(stores.slug, options.storeSlug.toLowerCase()),
    });
    if (bySlug) return bySlug;
  }

  const defaultStore = await db.query.stores.findFirst({
    where: eq(stores.isDefault, true),
  });
  if (defaultStore) return defaultStore;

  return db.query.stores.findFirst();
}
