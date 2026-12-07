import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { gatewayConfigs, products, productVariants } from "@/db/schema";
import { resolveStoreForRequest } from "@/lib/store-resolver";
import { CheckoutForm } from "@/components/CheckoutForm";

export const dynamic = "force-dynamic";

export default async function BuyProductPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ store?: string; email?: string; variant?: string }>;
}) {
  const { slug } = await props.params;
  const search = await props.searchParams;
  const reqHeaders = await headers();

  const store = await resolveStoreForRequest({
    host: reqHeaders.get("host"),
    storeSlug: search.store,
  });
  if (!store) notFound();

  const db = await getDb();
  const product = await db.query.products.findFirst({
    where: and(
      eq(products.storeId, store.id),
      eq(products.slug, slug.toLowerCase()),
      eq(products.status, "published"),
    ),
  });
  if (!product) notFound();

  const [variants, gateways] = await Promise.all([
    db.query.productVariants.findMany({
      where: and(
        eq(productVariants.productId, product.id),
        eq(productVariants.active, true),
      ),
    }),
    db.query.gatewayConfigs.findMany({
      where: and(
        eq(gatewayConfigs.storeId, store.id),
        eq(gatewayConfigs.enabled, true),
      ),
    }),
  ]);

  // Deduplicate gateways by provider (prefer live over sandbox)
  const uniqueGateways = Array.from(
    gateways.reduce((map, g) => {
      const prev = map.get(g.provider);
      if (!prev || g.mode === "live") map.set(g.provider, g);
      return map;
    }, new Map<string, (typeof gateways)[number]>()).values(),
  );

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            {store.name}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold text-slate-900">
            {product.name}
          </h1>
          {product.description && (
            <p className="mt-2 text-sm text-slate-600">{product.description}</p>
          )}
        </div>

        <CheckoutForm
          storeId={store.id}
          product={{
            id: product.id,
            name: product.name,
            pricingModel: product.pricingModel as "one_time" | "subscription" | "pwyw",
            basePriceCents: product.basePriceCents,
            minPriceCents: product.minPriceCents,
            currency: product.currency,
            allowExtraSeats: product.allowExtraSeats,
            extraSeatPriceCents: product.extraSeatPriceCents,
            extraSeatLabel: product.extraSeatLabel,
          }}
          variants={variants.map((v) => ({
            id: v.id,
            name: v.name,
            priceCents: v.priceCents,
            currency: v.currency,
          }))}
          gateways={uniqueGateways.map((g) => ({
            provider: g.provider,
            displayName: g.displayName,
            mode: g.mode,
          }))}
          prefillEmail={search.email || ""}
          preselectedVariantId={search.variant || variants[0]?.id || ""}
        />
      </div>
    </div>
  );
}
