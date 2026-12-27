import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { isDemoMode } from "@/lib/demo-mode";
import { hasPlatformProFeature } from "@/lib/platform-license.service";
import { loadStorefrontData } from "@/lib/storefront.service";
import { getServerLocale } from "@/lib/i18n.server";
import { StorefrontView } from "@/components/StorefrontView";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const db = await getDb();
  const store = await db.query.stores.findFirst({
    where: eq(stores.slug, slug.toLowerCase()),
  });
  if (!store) return { title: "Tienda no encontrada" };
  return {
    title: `${store.name} — Tienda oficial`,
    description:
      store.description ||
      `Tienda oficial de ${store.name} con entrega digital inmediata.`,
  };
}

export default async function StoreBySlugPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const db = await getDb();
  const store = await db.query.stores.findFirst({
    where: eq(stores.slug, slug.toLowerCase()),
  });
  if (!store) notFound();

  const [auth, canWhiteLabel, locale] = await Promise.all([
    requireSession().catch(() => null),
    hasPlatformProFeature("white_label").catch(() => false),
    getServerLocale(),
  ]);
  const isOwner = Boolean(auth && auth.user.id === store.ownerId);
  const data = await loadStorefrontData(store, {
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
      explicitStoreSlug={store.slug}
      isOwner={isOwner}
      hidePoweredBy={Boolean(canWhiteLabel && store.whiteLabelEnabled)}
    />
  );
}
