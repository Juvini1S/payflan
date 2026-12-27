import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  gatewayConfigs,
  productFiles,
  products,
  productVariants,
  stores,
} from "@/db/schema";
import type {
  StorefrontGateway,
  StorefrontProduct,
  StorefrontStore,
} from "@/components/StorefrontView";
import { parseGatewayFeeConfig } from "./pricing";
import { autoTranslateMerchantTexts } from "./auto-translate.service";
import type { AppLocale } from "./i18n";
import {
  getReviewStatsByProductIds,
  getReviewStatsByStoreIds,
} from "./reviews.service";

export async function loadStorefrontData(
  store: typeof stores.$inferSelect,
  options?: { includeSandbox?: boolean; locale?: AppLocale },
): Promise<{
  store: StorefrontStore;
  products: StorefrontProduct[];
  enabledGatewayNames: string[];
  enabledGateways: StorefrontGateway[];
}> {
  const db = await getDb();
  const [publishedProducts, variants, files, gateways, storeReviewMap] =
    await Promise.all([
      db.query.products.findMany({
        where: and(
          eq(products.storeId, store.id),
          eq(products.status, "published"),
        ),
        orderBy: [desc(products.createdAt)],
      }),
      db.query.productVariants.findMany({
        where: and(
          eq(productVariants.storeId, store.id),
          eq(productVariants.active, true),
        ),
      }),
      db.query.productFiles.findMany({
        where: eq(productFiles.storeId, store.id),
      }),
      db.query.gatewayConfigs.findMany({
        where: and(
          eq(gatewayConfigs.storeId, store.id),
          eq(gatewayConfigs.enabled, true),
        ),
      }),
      getReviewStatsByStoreIds([store.id]).catch(() => new Map()),
    ]);

  const productReviewMap = await getReviewStatsByProductIds(
    publishedProducts.map((p) => p.id),
  ).catch(() => new Map());

  const translatedMap = options?.locale
    ? await autoTranslateMerchantTexts(
        [store.description, ...publishedProducts.map((p) => p.description)],
        options.locale,
      )
    : new Map<string, string>();

  const includeSandbox = Boolean(options?.includeSandbox);
  const visibleGateways = includeSandbox
    ? gateways
    : gateways.filter((g) => g.mode === "live");

  const enabledGatewayNames = Array.from(
    new Set(visibleGateways.map((g) => g.displayName)),
  );
  const uniqueGateways = Array.from(
    visibleGateways
      .reduce((map, g) => {
        const prev = map.get(g.provider);
        if (!prev || g.mode === "live") map.set(g.provider, g);
        return map;
      }, new Map<string, (typeof gateways)[number]>())
      .values(),
  );
  const enabledGateways: StorefrontGateway[] = uniqueGateways.map((g) => {
    let parsedPublic: unknown = {};
    try {
      parsedPublic = JSON.parse(g.publicConfigJson || "{}");
    } catch {
      parsedPublic = {};
    }
    const fee = parseGatewayFeeConfig(parsedPublic);
    return {
      provider: g.provider,
      displayName: g.displayName,
      mode: g.mode,
      feePercent: fee.feePercent,
      feeFixedCents: fee.feeFixedCents,
    };
  });

  const storefrontProducts: StorefrontProduct[] = publishedProducts.map((p) => {
    const prodVariants = variants.filter((v) => v.productId === p.id);
    const prodFiles = files.filter((f) => f.productId === p.id);
    const minVariantPriceCents =
      prodVariants.length > 0
        ? Math.min(...prodVariants.map((v) => v.priceCents))
        : null;

    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: translatedMap.get(p.description.trim()) ?? p.description,
      category: p.category,
      coverUrl: p.coverUrl,
      deliveryType: p.deliveryType,
      stockQuantity: p.stockQuantity,
      shippingCents: p.shippingCents,
      pricingModel: p.pricingModel,
      billingInterval: p.billingInterval,
      basePriceCents: p.basePriceCents,
      compareAtPriceCents: p.compareAtPriceCents ?? null,
      currency: p.currency,
      licenseEnabled: p.licenseEnabled,
      fileCount: prodFiles.length,
      variantCount: prodVariants.length,
      minVariantPriceCents,
      reviewStats: productReviewMap.get(p.id) ?? null,
    };
  });

  return {
    store: {
      id: store.id,
      slug: store.slug,
      name: store.name,
      storeType: store.storeType,
      description:
        translatedMap.get(store.description.trim()) ?? store.description,
      logoUrl: store.logoUrl,
      primaryColor: store.primaryColor,
      defaultCurrency: store.defaultCurrency,
      supportEmail: store.supportEmail,
      whatsappNumber: store.whatsappNumber,
      whatsappGreeting: store.whatsappGreeting,
      freeShippingThresholdCents: store.freeShippingThresholdCents ?? null,
      reviewStats: storeReviewMap.get(store.id) ?? null,
    },
    products: storefrontProducts,
    enabledGatewayNames,
    enabledGateways,
  };
}
