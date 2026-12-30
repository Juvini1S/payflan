import type { Metadata } from "next";
import { headers } from "next/headers";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  gatewayConfigs,
  products,
  productVariants,
  stores,
  users,
} from "@/db/schema";
import { BRAND_NAME } from "@/lib/brand";
import { requireSession } from "@/lib/auth";
import { isDemoMode } from "@/lib/demo-mode";
import { hasPlatformProFeature } from "@/lib/platform-license.service";
import {
  getReviewStatsByProductIds,
  getReviewStatsByStoreIds,
} from "@/lib/reviews.service";
import { resolveCustomDomainStore } from "@/lib/store-resolver";
import { loadStorefrontData } from "@/lib/storefront.service";
import { autoTranslateMerchantTexts } from "@/lib/auto-translate.service";
import { getServerLocale } from "@/lib/i18n.server";
import { StorefrontView } from "@/components/StorefrontView";
import {
  InstanceHub,
  type HubFeaturedProduct,
  type HubStoreItem,
} from "@/components/InstanceHub";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  try {
    const reqHeaders = await headers();
    const customStore = await resolveCustomDomainStore(reqHeaders.get("host"));
    if (customStore) {
      const canWhiteLabel = await hasPlatformProFeature("white_label").catch(
        () => false,
      );
      const useCustomFavicon = Boolean(
        canWhiteLabel && customStore.whiteLabelEnabled && customStore.logoUrl,
      );
      return {
        title: `${customStore.name} — Official Store`,
        description:
          customStore.description ||
          `Official store for ${customStore.name} with instant delivery and PCI-free checkout.`,
        ...(useCustomFavicon && customStore.logoUrl
          ? {
              icons: {
                icon: customStore.logoUrl,
                shortcut: customStore.logoUrl,
                apple: customStore.logoUrl,
              },
            }
          : {}),
      };
    }
  } catch {
    // Fall back to default metadata
  }
  return {
    title: `${BRAND_NAME} — Store Hub & Customer Portal`,
    description:
      "Browse official stores and products with instant delivery, or manage your orders, downloads, and licenses in the Customer Portal.",
  };
}

export default async function HomePage() {
  const reqHeaders = await headers();
  let customDomainStore = null;
  try {
    customDomainStore = await resolveCustomDomainStore(reqHeaders.get("host"));
  } catch {
    customDomainStore = null;
  }

  // If accessed through a verified store custom domain, render that store's Storefront directly
  if (customDomainStore) {
    const [auth, canWhiteLabel, locale] = await Promise.all([
      requireSession().catch(() => null),
      hasPlatformProFeature("white_label").catch(() => false),
      getServerLocale(),
    ]);
    const isOwner = Boolean(auth && auth.user.id === customDomainStore.ownerId);
    const data = await loadStorefrontData(customDomainStore, {
      includeSandbox: isOwner || isDemoMode(),
      locale,
    });
    return (
      <StorefrontView
        locale={locale}
        store={data.store}
        products={data.products}
        enabledGatewayNames={data.enabledGatewayNames}
        enabledGateways={data.enabledGateways}
        isOwner={isOwner}
        hidePoweredBy={Boolean(
          canWhiteLabel && customDomainStore.whiteLabelEnabled,
        )}
      />
    );
  }

  const auth = await requireSession().catch(() => null);
  const demoMode = isDemoMode();
  let hubStores: HubStoreItem[] = [];
  let featuredProducts: HubFeaturedProduct[] = [];
  let hasAnyUser = false;

  try {
    const db = await getDb();
    const [
      firstUser,
      allStores,
      publishedProducts,
      activeVariants,
      activeGateways,
    ] = await Promise.all([
      db.query.users.findFirst({ columns: { id: true } }),
      db.query.stores.findMany({
        where: eq(stores.status, "active"),
        orderBy: [desc(stores.isDefault), desc(stores.createdAt)],
      }),
      db.query.products.findMany({
        where: eq(products.status, "published"),
        orderBy: [desc(products.createdAt)],
      }),
      db.query.productVariants.findMany({
        where: eq(productVariants.active, true),
      }),
      db.query.gatewayConfigs.findMany({
        where: eq(gatewayConfigs.enabled, true),
      }),
    ]);

    hasAnyUser = Boolean(firstUser);

    const storeById = new Map(allStores.map((s) => [s.id, s]));
    const [storeReviewStats, productReviewStats] = await Promise.all([
      getReviewStatsByStoreIds(allStores.map((s) => s.id)).catch(
        () => new Map(),
      ),
      getReviewStatsByProductIds(publishedProducts.map((p) => p.id)).catch(
        () => new Map(),
      ),
    ]);

    const productCountByStore = new Map<string, number>();
    for (const p of publishedProducts) {
      if (!storeById.has(p.storeId)) continue;
      productCountByStore.set(
        p.storeId,
        (productCountByStore.get(p.storeId) ?? 0) + 1,
      );
    }

    const gatewaysByStore = new Map<string, Set<string>>();
    for (const g of activeGateways) {
      const st = storeById.get(g.storeId);
      if (!st) continue;
      const canSeeSandbox =
        demoMode || Boolean(auth && auth.user.id === st.ownerId);
      if (g.mode !== "live" && !canSeeSandbox) continue;
      let set = gatewaysByStore.get(g.storeId);
      if (!set) {
        set = new Set<string>();
        gatewaysByStore.set(g.storeId, set);
      }
      set.add(g.displayName);
    }

    hubStores = allStores.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      storeType: s.storeType,
      description: s.description,
      logoUrl: s.logoUrl,
      primaryColor: s.primaryColor,
      defaultCurrency: s.defaultCurrency,
      productCount: productCountByStore.get(s.id) ?? 0,
      gatewayNames: Array.from(gatewaysByStore.get(s.id) ?? []),
      reviewStats: storeReviewStats.get(s.id) ?? null,
    }));

    // Build balanced featured products across active stores (up to 6 items)
    const minVariantPriceByProduct = new Map<string, number>();
    for (const v of activeVariants) {
      const prev = minVariantPriceByProduct.get(v.productId);
      if (prev === undefined || v.priceCents < prev) {
        minVariantPriceByProduct.set(v.productId, v.priceCents);
      }
    }

    const productsByStore = new Map<string, typeof publishedProducts>();
    for (const p of publishedProducts) {
      if (!storeById.has(p.storeId)) continue;
      const arr = productsByStore.get(p.storeId) ?? [];
      arr.push(p);
      productsByStore.set(p.storeId, arr);
    }

    const picked: typeof publishedProducts = [];
    const maxFeatured = 6;
    let round = 0;
    while (picked.length < maxFeatured && round < maxFeatured) {
      let addedInRound = false;
      for (const s of allStores) {
        const list = productsByStore.get(s.id);
        if (list && list[round]) {
          picked.push(list[round]);
          addedInRound = true;
          if (picked.length >= maxFeatured) break;
        }
      }
      if (!addedInRound) break;
      round += 1;
    }

    featuredProducts = picked.map((p) => {
      const st = storeById.get(p.storeId)!;
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        description: p.description,
        coverUrl: p.coverUrl,
        basePriceCents: p.basePriceCents,
        compareAtPriceCents: p.compareAtPriceCents ?? null,
        minVariantPriceCents: minVariantPriceByProduct.get(p.id) ?? null,
        currency: p.currency,
        pricingModel: p.pricingModel,
        billingInterval: p.billingInterval,
        deliveryType: p.deliveryType,
        licenseEnabled: p.licenseEnabled,
        storeSlug: st.slug,
        storeName: st.name,
        storeColor: st.primaryColor || "#059669",
        reviewStats: productReviewStats.get(p.id) ?? null,
      };
    });
  } catch {
    hubStores = [];
    featuredProducts = [];
  }

  const ownedStoreLogo = auth ? (hubStores[0]?.logoUrl ?? null) : null;
  const locale = await getServerLocale();

  const translatedMap = await autoTranslateMerchantTexts(
    [
      ...hubStores.map((s) => s.description),
      ...featuredProducts.map((p) => p.description),
    ],
    locale,
  );
  const localizedStores = hubStores.map((s) => ({
    ...s,
    description: translatedMap.get(s.description.trim()) ?? s.description,
  }));
  const localizedFeatured = featuredProducts.map((p) => ({
    ...p,
    description: translatedMap.get(p.description.trim()) ?? p.description,
  }));

  return (
    <InstanceHub
      locale={locale}
      stores={localizedStores}
      featuredProducts={localizedFeatured}
      hasAnyUser={hasAnyUser}
      currentUser={
        auth
          ? {
              name: auth.user.name,
              email: auth.user.email,
              logoUrl: ownedStoreLogo,
            }
          : null
      }
    />
  );
}
