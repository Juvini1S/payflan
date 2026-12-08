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
 * Resolves a store ONLY when the incoming Host matches a verified Pro custom domain.
 * Returns null on the primary platform domain so `/` can display the Payments landing page.
 */
export async function resolveCustomDomainStore(
  rawHost: string | null | undefined,
) {
  const hostname = normalizeHostname(rawHost);
  if (!hostname || hostname === "localhost" || hostname === "127.0.0.1") {
    return null;
  }

  const domainsEnabled = await hasPlatformProFeature("custom_domains");
  if (!domainsEnabled) return null;

  const db = await getDb();
  const domain = await db.query.storeDomains.findFirst({
    where: and(
      eq(storeDomains.hostname, hostname),
      isNotNull(storeDomains.verifiedAt),
    ),
  });
  if (!domain) return null;

  const matchedStore = await db.query.stores.findFirst({
    where: eq(stores.id, domain.storeId),
  });
  return matchedStore ?? null;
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
  const customDomainStore = await resolveCustomDomainStore(options.host);
  if (customDomainStore) return customDomainStore;

  const db = await getDb();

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
