import { redirect } from "next/navigation";
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { getDb } from "@/db";
import {
  apiKeys,
  coupons,
  customers,
  gatewayConfigs,
  licenseActivations,
  orders,
  productFiles,
  productLicenses,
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
import { parseGatewayFeeConfig } from "@/lib/pricing";
import { discoverStoreWebhookPresets } from "@/lib/webhook-presets.service";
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
  const defaultStore = userStores.find((s) => s.isDefault) ?? userStores[0];
  const activeStore =
    (search.store
      ? userStores.find((s) => s.id === search.store)
      : defaultStore) ??
    defaultStore ??
    null;

  const [
    storeProducts,
    storeVariants,
    storeFiles,
    storeOrders,
    storeLicenses,
    storeCustomers,
    storeActivations,
    storeGateways,
    storeCoupons,
    storeApiKeys,
    storeWebhooks,
    recentDeliveries,
    domains,
    license,
    appUrl,
    issuerPrivateKey,
    webhookCatalogProviders,
  ] = await Promise.all([
    activeStore
      ? db.query.products.findMany({
          where: and(
            eq(products.storeId, activeStore.id),
            ne(products.status, "archived"),
          ),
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
      ? db.query.productLicenses.findMany({
          where: eq(productLicenses.storeId, activeStore.id),
          orderBy: [desc(productLicenses.createdAt)],
          limit: 200,
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.customers.findMany({
          where: eq(customers.storeId, activeStore.id),
        })
      : Promise.resolve([]),
    activeStore
      ? db.query.licenseActivations.findMany({
          where: and(
            eq(licenseActivations.storeId, activeStore.id),
            isNull(licenseActivations.deactivatedAt),
          ),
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
    activeStore
      ? discoverStoreWebhookPresets(activeStore.id, activeStore.defaultCurrency)
      : Promise.resolve([]),
  ]);

  const productMap = new Map(storeProducts.map((p) => [p.id, p]));
  const customerMap = new Map(storeCustomers.map((c) => [c.id, c]));
  const orderMap = new Map(storeOrders.map((o) => [o.id, o]));
  const activationCountMap = new Map<string, number>();
  for (const act of storeActivations) {
    activationCountMap.set(
      act.licenseId,
      (activationCountMap.get(act.licenseId) ?? 0) + 1,
    );
  }

  return (
    <DashboardWorkspace
      key={activeStore?.id ?? "no-store"}
      user={{ name: auth.user.name, email: auth.user.email }}
      appUrl={appUrl}
      defaultExternalLicenseApiUrl={(await getEnv("EXTERNAL_LICENSE_API_URL"))?.trim() || ""}
      activeStoreId={activeStore?.id ?? ""}
      initialTab={search.tab}
      stores={userStores.map((s) => ({
        id: s.id,
        slug: s.slug,
        name: s.name,
        description: s.description,
        logoUrl: s.logoUrl,
        primaryColor: s.primaryColor,
        defaultCurrency: s.defaultCurrency,
        supportEmail: s.supportEmail,
        licenseApiUrl: s.licenseApiUrl,
        allowedRedirectDomainsJson: s.allowedRedirectDomainsJson,
        currencyRatesJson: s.currencyRatesJson,
        telegramChatId: s.telegramChatId,
        telegramAlertsEnabled: s.telegramAlertsEnabled,
        hasTelegramBotToken: Boolean(s.telegramBotTokenEncrypted),
        whiteLabelEnabled: s.whiteLabelEnabled,
        hasDiscordWebhook: Boolean(s.discordWebhookEncrypted),
        hasSlackWebhook: Boolean(s.slackWebhookEncrypted),
        emailCustomizationJson: s.emailCustomizationJson,
        isDefault: s.isDefault,
      }))}
      initialProducts={storeProducts.map((p) => ({
        ...p,
        variants: storeVariants.filter((v) => v.productId === p.id),
        files: storeFiles.filter((f) => f.productId === p.id),
      }))}
      initialOrders={storeOrders}
      initialLicenses={storeLicenses.map((lic) => {
        const prod = productMap.get(lic.productId);
        const cust = customerMap.get(lic.customerId);
        const ord = orderMap.get(lic.orderId);
        return {
          id: lic.id,
          licenseKey: lic.licenseKey,
          status: lic.status,
          seatLimit: lic.seatLimit,
          expiresAt: lic.expiresAt,
          createdAt: lic.createdAt,
          productId: lic.productId,
          productName: prod?.name ?? "Producto",
          licensePlan: prod?.licensePlan ?? null,
          externalProductId: prod?.externalProductId ?? null,
          customerEmail: cust?.email ?? ord?.customerEmail ?? "",
          customerName: cust?.name ?? ord?.customerName ?? "",
          orderNumber: ord?.orderNumber ?? "",
          activeInstances: activationCountMap.get(lic.id) ?? 0,
        };
      })}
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
        name: w.name || "",
        url: w.url,
        events: JSON.parse(w.eventsJson || '["*"]') as string[],
        active: w.active,
        createdAt: w.createdAt,
      }))}
      initialDeliveries={recentDeliveries}
      gatewayCatalog={listAllGateways()}
      configuredGateways={storeGateways.map((g) => {
        let parsedPublic: unknown = {};
        try {
          parsedPublic = JSON.parse(g.publicConfigJson || "{}");
        } catch {
          parsedPublic = {};
        }
        const fee = parseGatewayFeeConfig(parsedPublic);
        return {
          id: g.id,
          provider: g.provider,
          mode: g.mode,
          enabled: g.enabled,
          displayName: g.displayName,
          feePercent: fee.feePercent,
          feeFixedCents: fee.feeFixedCents,
        };
      })}
      initialDomains={domains}
      initialLicense={license}
      isLicenseIssuer={Boolean(issuerPrivateKey) && auth.user.role === "owner"}
      webhookCatalogProviders={webhookCatalogProviders}
    />
  );
}
