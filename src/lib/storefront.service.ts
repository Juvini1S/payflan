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
  StorefrontProduct,
  StorefrontStore,
} from "@/components/StorefrontView";

export async function loadStorefrontData(
  store: typeof stores.$inferSelect,
): Promise<{
  store: StorefrontStore;
  products: StorefrontProduct[];
  enabledGatewayNames: string[];
}> {
  const db = await getDb();
  const [publishedProducts, variants, files, gateways] = await Promise.all([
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
  ]);

  const enabledGatewayNames = Array.from(
    new Set(gateways.map((g) => g.displayName)),
  );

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
      description: p.description,
      category: p.category,
      coverUrl: p.coverUrl,
      pricingModel: p.pricingModel,
      billingInterval: p.billingInterval,
      basePriceCents: p.basePriceCents,
      currency: p.currency,
      licenseEnabled: p.licenseEnabled,
      fileCount: prodFiles.length,
      variantCount: prodVariants.length,
      minVariantPriceCents,
    };
  });

  return {
    store: {
      id: store.id,
      slug: store.slug,
      name: store.name,
      description: store.description,
      logoUrl: store.logoUrl,
      primaryColor: store.primaryColor,
      defaultCurrency: store.defaultCurrency,
      supportEmail: store.supportEmail,
    },
    products: storefrontProducts,
    enabledGatewayNames,
  };
}
