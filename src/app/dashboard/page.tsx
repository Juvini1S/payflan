import { redirect } from "next/navigation";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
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
  subscriptions,
  webhookDeliveries,
  webhookEndpoints,
} from "@/db/schema";
import { listAllGateways } from "@/gateways/catalog";
import { requireSession } from "@/lib/auth";
import { getAppUrl, getEnv } from "@/lib/env";
import { getPlatformLicenseStatus } from "@/lib/platform-license.service";
import { parseGatewayFeeConfig } from "@/lib/pricing";
import { discoverStoreWebhookPresets } from "@/lib/webhook-presets.service";
import { getServerLocale } from "@/lib/i18n.server";
import { isDemoMode } from "@/lib/demo-mode";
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
    storeSubscriptions,
    envAuthSecret,
    envEncKey,
    envResendKey,
    envEmailFrom,
    envTelegramToken,
    envR2Bucket,
    envGitHubToken,
    envDbUrl,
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
    activeStore
      ? db.query.subscriptions.findMany({
          where: eq(subscriptions.storeId, activeStore.id),
        })
      : Promise.resolve([]),
    getEnv("AUTH_SECRET"),
    getEnv("ENCRYPTION_KEY"),
    getEnv("RESEND_API_KEY"),
    getEnv("EMAIL_FROM"),
    getEnv("TELEGRAM_BOT_TOKEN"),
    getEnv("R2_BUCKET"),
    getEnv("GITHUB_ACCESS_TOKEN"),
    getEnv("DATABASE_URL"),
  ]);

  const productMap = new Map(storeProducts.map((p) => [p.id, p]));
  const variantMap = new Map(storeVariants.map((v) => [v.id, v]));
  const customerMap = new Map(storeCustomers.map((c) => [c.id, c]));
  const orderMap = new Map(storeOrders.map((o) => [o.id, o]));
  const activationCountMap = new Map<string, number>();
  for (const act of storeActivations) {
    activationCountMap.set(
      act.licenseId,
      (activationCountMap.get(act.licenseId) ?? 0) + 1,
    );
  }

  // Aggregate CRM customer metrics (LTV, orders, licenses, active subscriptions, marketing opt-in)
  const crmCustomers = storeCustomers.map((cust) => {
    const emailLower = cust.email.trim().toLowerCase();
    const custOrders = storeOrders.filter(
      (o) => o.customerEmail.trim().toLowerCase() === emailLower,
    );
    const paidOrders = custOrders.filter((o) => o.status === "paid");
    const totalSpentCents = paidOrders.reduce(
      (sum, o) => sum + Math.max(0, o.totalCents - o.refundedCents),
      0,
    );
    const custLicenses = storeLicenses.filter((l) => l.customerId === cust.id);
    const custActiveSubs = storeSubscriptions.filter(
      (s) => s.customerId === cust.id && s.status === "active",
    );
    let marketingOptIn = false;
    for (const o of custOrders) {
      try {
        const meta = JSON.parse(o.customDataJson || "{}") as {
          marketing_opt_in?: string;
        };
        if (meta.marketing_opt_in === "true") {
          marketingOptIn = true;
          break;
        }
      } catch {
        // ignore
      }
    }
    const lastOrderAt = paidOrders[0]?.createdAt ?? custOrders[0]?.createdAt ?? null;
    return {
      id: cust.id,
      email: cust.email,
      name: cust.name,
      createdAt: cust.createdAt,
      paidOrdersCount: paidOrders.length,
      licensesCount: custLicenses.length,
      activeSubscriptionsCount: custActiveSubs.length,
      totalSpentCents,
      currency: paidOrders[0]?.currency || activeStore?.defaultCurrency || "USD",
      marketingOptIn,
      lastOrderAt,
    };
  });

  // Estimated active MRR in store's default currency cents
  let activeMrrCents = 0;
  for (const sub of storeSubscriptions) {
    if (sub.status !== "active") continue;
    const prod = productMap.get(sub.productId);
    const vari = sub.variantId ? variantMap.get(sub.variantId) : undefined;
    const price = vari?.priceCents ?? prod?.basePriceCents ?? 0;
    const interval = vari ? vari.billingInterval : prod?.billingInterval;
    if (interval === "year") {
      activeMrrCents += Math.round(price / 12);
    } else if (interval === "month") {
      activeMrrCents += price;
    }
  }

  const setupDiagnostics = [
    {
      key: "APP_URL",
      label: "URL pública de la instancia",
      configured: Boolean(appUrl && !appUrl.includes("localhost")),
      required: true,
      detail: appUrl || "No definida",
    },
    {
      key: "DATABASE_URL",
      label: "Base de datos (SQLite / Turso)",
      configured: true,
      required: true,
      detail: envDbUrl?.startsWith("libsql:") ? "Turso (libSQL remoto)" : "SQLite local persistente",
    },
    {
      key: "AUTH_SECRET",
      label: "Firma de sesiones HttpOnly",
      configured: Boolean(envAuthSecret),
      required: true,
      detail: envAuthSecret ? "Activo (cifrado)" : "Usando secreto efímero",
    },
    {
      key: "ENCRYPTION_KEY",
      label: "Cifrado AES-256-GCM de pasarelas",
      configured: Boolean(envEncKey),
      required: true,
      detail: envEncKey ? "Activo" : "Falta configurar",
    },
    {
      key: "RESEND_API_KEY",
      label: "Envío de correos transaccionales",
      configured: Boolean(envResendKey && envEmailFrom),
      required: false,
      detail: envResendKey ? `Remitente: ${envEmailFrom || "sin definir"}` : "Modo consola (solo logs)",
    },
    {
      key: "TELEGRAM_BOT_TOKEN",
      label: "Alertas y respaldos en Telegram",
      configured: Boolean(envTelegramToken || activeStore?.telegramAlertsEnabled),
      required: false,
      detail: activeStore?.telegramAlertsEnabled
        ? "Configurado por tienda"
        : envTelegramToken
          ? "Configurado global (.env)"
          : "Sin configurar",
    },
    {
      key: "R2_BUCKET",
      label: "Almacenamiento en la nube (Cloudflare R2)",
      configured: Boolean(envR2Bucket),
      required: false,
      detail: envR2Bucket ? `Bucket: ${envR2Bucket}` : "Usando disco local (/data/storage)",
    },
    {
      key: "GITHUB_ACCESS_TOKEN",
      label: "Entrega automática de repos privados (Pro)",
      configured: Boolean(envGitHubToken),
      required: false,
      detail: envGitHubToken ? "Token GitHub activo" : "Opcional (solo para productos con repo privado)",
    },
  ];

  // Consolidated Multi-store summary when owner has 2+ stores
  let multiStoreSummary: {
    storeCount: number;
    totalPaidOrders: number;
    netByCurrency: Record<
      string,
      { grossCents: number; feeCents: number; netCents: number }
    >;
    perStore: Array<{
      id: string;
      name: string;
      slug: string;
      paidOrders: number;
      netByCurrency: Record<string, number>;
    }>;
  } | null = null;

  if (userStores.length > 1) {
    const allStoreIds = userStores.map((s) => s.id);
    const allPaidOrders = await db.query.orders.findMany({
      where: and(
        inArray(orders.storeId, allStoreIds),
        eq(orders.status, "paid"),
      ),
    });

    const netByCurrency: Record<
      string,
      { grossCents: number; feeCents: number; netCents: number }
    > = {};
    const perStoreMap = new Map<
      string,
      {
        id: string;
        name: string;
        slug: string;
        paidOrders: number;
        netByCurrency: Record<string, number>;
      }
    >(
      userStores.map((s) => [
        s.id,
        {
          id: s.id,
          name: s.name,
          slug: s.slug,
          paidOrders: 0,
          netByCurrency: {},
        },
      ]),
    );

    for (const o of allPaidOrders) {
      const cur = o.currency.toUpperCase();
      const gross = Math.max(0, o.totalCents - o.refundedCents);
      let fee = 0;
      try {
        const parsed = JSON.parse(o.customDataJson || "{}") as Record<
          string,
          unknown
        >;
        const rawFee = Number(parsed?.gateway_fee_cents ?? 0);
        if (Number.isFinite(rawFee) && rawFee > 0) {
          fee = Math.min(gross, Math.round(rawFee));
        }
      } catch {
        fee = 0;
      }
      const net = Math.max(0, gross - fee);

      const prev = netByCurrency[cur] ?? {
        grossCents: 0,
        feeCents: 0,
        netCents: 0,
      };
      netByCurrency[cur] = {
        grossCents: prev.grossCents + gross,
        feeCents: prev.feeCents + fee,
        netCents: prev.netCents + net,
      };

      const st = perStoreMap.get(o.storeId);
      if (st) {
        st.paidOrders += 1;
        st.netByCurrency[cur] = (st.netByCurrency[cur] || 0) + net;
      }
    }

    multiStoreSummary = {
      storeCount: userStores.length,
      totalPaidOrders: allPaidOrders.length,
      netByCurrency,
      perStore: Array.from(perStoreMap.values()),
    };
  }

  const locale = await getServerLocale();

  return (
    <DashboardWorkspace
      key={activeStore?.id ?? "no-store"}
      locale={locale}
      demoMode={isDemoMode()}
      user={{ name: auth.user.name, email: auth.user.email }}
      appUrl={appUrl}
      defaultExternalLicenseApiUrl={(await getEnv("EXTERNAL_LICENSE_API_URL"))?.trim() || ""}
      activeStoreId={activeStore?.id ?? ""}
      initialTab={search.tab}
      stores={userStores.map((s) => ({
        id: s.id,
        slug: s.slug,
        name: s.name,
        storeType: s.storeType,
        description: s.description,
        logoUrl: s.logoUrl,
        primaryColor: s.primaryColor,
        defaultCurrency: s.defaultCurrency,
        supportEmail: s.supportEmail,
        whatsappNumber: s.whatsappNumber,
        whatsappGreeting: s.whatsappGreeting,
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
        applePayDomainAssociation: s.applePayDomainAssociation,
        metaPixelId: s.metaPixelId,
        ga4MeasurementId: s.ga4MeasurementId,
        tiktokPixelId: s.tiktokPixelId,
        abandonedRecoveryEnabled: s.abandonedRecoveryEnabled,
        collectTaxId: s.collectTaxId,
        freeShippingThresholdCents: s.freeShippingThresholdCents ?? null,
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
      crmCustomers={crmCustomers}
      activeMrrCents={activeMrrCents}
      setupDiagnostics={setupDiagnostics}
      multiStoreSummary={multiStoreSummary}
    />
  );
}
