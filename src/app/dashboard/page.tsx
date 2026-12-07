import { redirect } from "next/navigation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  apiKeys,
  coupons,
  gatewayConfigs,
  orders,
  productFiles,
  products,
  productVariants,
  storeDomains,
  stores,
  webhookDeliveries,
  webhookEndpoints,
} from "@/db/schema";
import { listAllGateways } from "@/gateways/catalog";
import { requireSession } from "@/lib/auth";
import { getAppUrl, getEnv } from "@/lib/env";
import { getPlatformLicenseStatus } from "@/lib/platform-license.service";
import { DashboardWorkspace } from "@/components/DashboardWorkspace";

export const dynamic = "force-dynamic";

export default async function DashboardPage(props: {
  searchParams: Promise<{ store?: string; tab?: string }>;
}) {
  const auth = await requireSession();
  if (!auth) {
    redirect("/login");
  }

  const search = await props.searchParams;
  const db = await getDb();
  const userStores = await db.query.stores.findMany({
    where: eq(stores.ownerId, auth.user.id),
  });
  const activeStore =
    (search.store
      ? userStores.find((s) => s.id === search.store)
      : userStores[0]) ??
    userStores[0] ??
    null;

  const [
    storeProducts,
    storeVariants,
    storeFiles,
    storeOrders,
    storeGateways,
    storeCoupons,
    storeApiKeys,
    storeWebhooks,
    recentDeliveries,
    domains,
    license,
    appUrl,
    issuerPrivateKey,
  ] = await Promise.all([
    activeStore
      ? db.query.products.findMany({
          where: eq(products.storeId, activeStore.id),
          orderBy: [desc(products.createdAt)],
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.productVariants.findMany({
          where: eq(productVariants.storeId, activeStore.id),
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.productFiles.findMany({
          where: eq(productFiles.storeId, activeStore.id),
          orderBy: [desc(productFiles.createdAt)],
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.orders.findMany({
          where: eq(orders.storeId, activeStore.id),
          orderBy: [desc(orders.createdAt)],
          limit: 100,
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.gatewayConfigs.findMany({
          where: eq(gatewayConfigs.storeId, activeStore.id),
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.coupons.findMany({
          where: eq(coupons.storeId, activeStore.id),
          orderBy: [desc(coupons.createdAt)],
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.apiKeys.findMany({
          where: and(
            eq(apiKeys.storeId, activeStore.id),
            isNull(apiKeys.revokedAt),
          ),
          orderBy: [desc(apiKeys.createdAt)],
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.webhookEndpoints.findMany({
          where: eq(webhookEndpoints.storeId, activeStore.id),
          orderBy: [desc(webhookEndpoints.createdAt)],
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.webhookDeliveries.findMany({
          where: eq(webhookDeliveries.storeId, activeStore.id),
          orderBy: [desc(webhookDeliveries.createdAt)],
          limit: 20,
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.storeDomains.findMany({
          where: eq(storeDomains.storeId, activeStore.id),
        })
      : Promise.resolve([]),
    getPlatformLicenseStatus(),
    getAppUrl(),
    getEnv("LICENSE_ISSUER_PRIVATE_KEY"),
  ]);

  return (
    <DashboardWorkspace
      key={activeStore?.id ?? "no-store"}
      user={{ name: auth.user.name, email: auth.user.email }}
      appUrl={appUrl}
      activeStoreId={activeStore?.id ?? ""}
      initialTab={search.tab}
      stores={userStores}
      initialProducts={storeProducts.map((p) => ({
        ...p,
        variants: storeVariants.filter((v) => v.productId === p.id),
        files: storeFiles.filter((f) => f.productId === p.id),
      }))}
      initialOrders={storeOrders}
      initialCoupons={storeCoupons}
      initialApiKeys={storeApiKeys.map((k) => ({
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        scopes: JSON.parse(k.scopesJson || "[]") as string[],
        lastUsedAt: k.lastUsedAt,
        createdAt: k.createdAt,
      }))}
      initialWebhooks={storeWebhooks.map((w) => ({
        id: w.id,
        url: w.url,
        events: JSON.parse(w.eventsJson || '["*"]') as string[],
        active: w.active,
        createdAt: w.createdAt,
      }))}
      initialDeliveries={recentDeliveries}
      gatewayCatalog={listAllGateways()}
      configuredGateways={storeGateways.map((g) => ({
        id: g.id,
        provider: g.provider,
        mode: g.mode,
        enabled: g.enabled,
        displayName: g.displayName,
      }))}
      initialDomains={domains}
      initialLicense={license}
      isLicenseIssuer={Boolean(issuerPrivateKey) && auth.user.role === "owner"}
    />
  );
}
