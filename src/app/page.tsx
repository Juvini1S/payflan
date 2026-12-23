import type { Metadata } from "next";
import { headers } from "next/headers";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { gatewayConfigs, products, stores, users } from "@/db/schema";
import { BRAND_NAME } from "@/lib/brand";
import { requireSession } from "@/lib/auth";
import { isDemoMode } from "@/lib/demo-mode";
import { hasPlatformProFeature } from "@/lib/platform-license.service";
import { resolveCustomDomainStore } from "@/lib/store-resolver";
import { loadStorefrontData } from "@/lib/storefront.service";
import { getServerLocale } from "@/lib/i18n.server";
import { StorefrontView } from "@/components/StorefrontView";
import { InstanceHub, type HubStoreItem } from "@/components/InstanceHub";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  try {
    const reqHeaders = await headers();
    const customStore = await resolveCustomDomainStore(reqHeaders.get("host"));
    if (customStore) {
      return {
        title: `${customStore.name} — Tienda oficial`,
        description:
          customStore.description ||
          `Tienda oficial de ${customStore.name} con entrega digital inmediata.`,
      };
    }
  } catch {
    // Fall back to default metadata
  }
  return {
    title: `${BRAND_NAME} — Centro de tiendas y portal de pagos`,
    description:
      "Explora nuestras tiendas digitales o consulta tus compras, licencias y descargas en el Portal de Clientes.",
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
  let hubStores: HubStoreItem[] = [];
  let hasAnyUser = false;

  try {
    const db = await getDb();
    const [firstUser, allStores, publishedProducts, activeGateways] =
      await Promise.all([
        db.query.users.findFirst({ columns: { id: true } }),
        db.query.stores.findMany({
          where: eq(stores.status, "active"),
          orderBy: [desc(stores.isDefault), desc(stores.createdAt)],
        }),
        db.query.products.findMany({
          where: eq(products.status, "published"),
        }),
        db.query.gatewayConfigs.findMany({
          where: eq(gatewayConfigs.enabled, true),
        }),
      ]);

    hasAnyUser = Boolean(firstUser);

    const productCountByStore = new Map<string, number>();
    for (const p of publishedProducts) {
      productCountByStore.set(
        p.storeId,
        (productCountByStore.get(p.storeId) ?? 0) + 1,
      );
    }

    const gatewaysByStore = new Map<string, Set<string>>();
    for (const g of activeGateways) {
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
      description: s.description,
      logoUrl: s.logoUrl,
      primaryColor: s.primaryColor,
      defaultCurrency: s.defaultCurrency,
      productCount: productCountByStore.get(s.id) ?? 0,
      gatewayNames: Array.from(gatewaysByStore.get(s.id) ?? []),
    }));
  } catch {
    hubStores = [];
  }

  const ownedStoreLogo = auth
    ? hubStores[0]?.logoUrl ?? null
    : null;

  const locale = await getServerLocale();

  return (
    <InstanceHub
      locale={locale}
      stores={hubStores}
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
