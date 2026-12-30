import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  gatewayConfigs,
  productLicenses,
  products,
  productVariants,
  stores,
} from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { decryptWithSecret } from "@/lib/crypto";
import { parseCurrencyRates } from "@/lib/currency";
import { isDemoMode } from "@/lib/demo-mode";
import { getEnv } from "@/lib/env";
import { hasPlatformProFeature } from "@/lib/platform-license.service";
import { parseGatewayFeeConfig } from "@/lib/pricing";
import { autoTranslateMerchantTexts } from "@/lib/auto-translate.service";
import { getProductReviewsPublic } from "@/lib/reviews.service";
import { resolveStoreForRequest } from "@/lib/store-resolver";
import { CheckoutForm } from "@/components/CheckoutForm";
import { ConversionPixels } from "@/components/ConversionPixels";
import { LanguageToggle } from "@/components/LanguageToggle";
import { PoweredByBadge } from "@/components/PoweredByBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getServerLocale } from "@/lib/i18n.server";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  try {
    const { slug } = await props.params;
    const db = await getDb();
    const product = await db.query.products.findFirst({
      where: and(
        eq(products.slug, slug.toLowerCase()),
        eq(products.status, "published"),
      ),
    });
    if (!product) return { title: "Producto no encontrado" };
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, product.storeId),
    });
    const canWhiteLabel = store
      ? await hasPlatformProFeature("white_label").catch(() => false)
      : false;
    const useCustomFavicon = Boolean(
      canWhiteLabel && store?.whiteLabelEnabled && store?.logoUrl,
    );
    return {
      title: store ? `${product.name} — ${store.name}` : product.name,
      description:
        product.description ||
        `Buy ${product.name} with instant delivery and PCI-free checkout.`,
      ...(useCustomFavicon && store?.logoUrl
        ? {
            icons: {
              icon: store.logoUrl,
              shortcut: store.logoUrl,
              apple: store.logoUrl,
            },
          }
        : {}),
    };
  } catch {
    return { title: "Checkout seguro" };
  }
}

export default async function BuyProductPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    store?: string;
    email?: string;
    variant?: string;
    billing?: string;
    currency?: string;
    seats?: string;
    renew?: string;
    embed?: string;
  }>;
}) {
  const { slug } = await props.params;
  const search = await props.searchParams;
  const reqHeaders = await headers();
  const locale = await getServerLocale();

  const db = await getDb();
  let resolvedStore = await resolveStoreForRequest({
    host: reqHeaders.get("host"),
    storeSlug: search.store,
  });

  let product = resolvedStore
    ? await db.query.products.findFirst({
        where: and(
          eq(products.storeId, resolvedStore.id),
          eq(products.slug, slug.toLowerCase()),
          eq(products.status, "published"),
        ),
      })
    : undefined;

  // Fallback for direct /buy/<slug> links when the product belongs to a secondary store
  if (!product && !search.store) {
    const anyStoreProduct = await db.query.products.findFirst({
      where: and(
        eq(products.slug, slug.toLowerCase()),
        eq(products.status, "published"),
      ),
    });
    if (anyStoreProduct) {
      const ownerStore = await db.query.stores.findFirst({
        where: eq(stores.id, anyStoreProduct.storeId),
      });
      if (ownerStore) {
        product = anyStoreProduct;
        resolvedStore = ownerStore;
      }
    }
  }

  if (!resolvedStore || !product) notFound();
  const store = resolvedStore;

  const [variants, gateways, auth, bumpCandidate, reviewsSummary] =
    await Promise.all([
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
      requireSession().catch(() => null),
      product.orderBumpProductId && product.orderBumpProductId !== product.id
        ? db.query.products.findFirst({
            where: and(
              eq(products.id, product.orderBumpProductId),
              eq(products.storeId, store.id),
              eq(products.status, "published"),
            ),
          })
        : Promise.resolve(undefined),
      getProductReviewsPublic(product.id, 6).catch(() => ({
        stats: null,
        reviews: [],
      })),
    ]);

  const activeOrderBumpRaw =
    bumpCandidate &&
    bumpCandidate.pricingModel === "one_time" &&
    (bumpCandidate.deliveryType !== "physical" ||
      bumpCandidate.stockQuantity === null ||
      bumpCandidate.stockQuantity === undefined ||
      bumpCandidate.stockQuantity > 0)
      ? {
          productId: bumpCandidate.id,
          name: bumpCandidate.name,
          description:
            product.orderBumpDescription?.trim() || bumpCandidate.description,
          headline: product.orderBumpHeadline?.trim() || "",
          coverUrl: bumpCandidate.coverUrl,
          deliveryType: bumpCandidate.deliveryType,
          shippingCents: bumpCandidate.shippingCents,
          basePriceCents: bumpCandidate.basePriceCents,
          currency: bumpCandidate.currency,
          overridePriceCents: product.orderBumpPriceCents,
        }
      : undefined;

  const translatedMap = await autoTranslateMerchantTexts(
    [
      product.description,
      ...variants.map((v) => v.name),
      ...variants.map((v) => v.description),
      activeOrderBumpRaw?.headline,
      activeOrderBumpRaw?.description,
    ],
    locale,
  );

  const localizedProductDescription =
    translatedMap.get(product.description.trim()) ?? product.description;

  const activeOrderBump = activeOrderBumpRaw
    ? {
        ...activeOrderBumpRaw,
        headline:
          translatedMap.get(activeOrderBumpRaw.headline.trim()) ??
          activeOrderBumpRaw.headline,
        description:
          translatedMap.get(activeOrderBumpRaw.description.trim()) ??
          activeOrderBumpRaw.description,
      }
    : undefined;

  const canUseSandbox =
    isDemoMode() || Boolean(auth && auth.user.id === store.ownerId);
  const visibleGateways = canUseSandbox
    ? gateways
    : gateways.filter((g) => g.mode === "live");

  // Deduplicate gateways by provider (prefer live over sandbox)
  const uniqueGateways = Array.from(
    visibleGateways
      .reduce((map, g) => {
        const prev = map.get(g.provider);
        if (!prev || g.mode === "live") map.set(g.provider, g);
        return map;
      }, new Map<string, (typeof gateways)[number]>())
      .values(),
  );

  // Extract only public (non-secret) client ID for PayPal Smart Buttons iframe SDK
  let paypalClientId: string | undefined;
  const paypalRow = uniqueGateways.find((g) => g.provider === "paypal");
  if (paypalRow) {
    try {
      const encKey = await getEnv("ENCRYPTION_KEY");
      if (encKey) {
        const creds = JSON.parse(
          await decryptWithSecret(paypalRow.encryptedCredentials, encKey),
        ) as { clientId?: string };
        if (creds.clientId) paypalClientId = creds.clientId.trim();
      }
    } catch {
      // Fall back to standard redirect button if decryption unavailable
    }
  }

  const billingParam = search.billing?.trim().toLowerCase();
  let matchedVariantId = search.variant
    ? variants.find((v) => v.id === search.variant)?.id
    : undefined;
  if (!matchedVariantId && billingParam) {
    if (
      billingParam === "lifetime" ||
      billingParam === "once" ||
      billingParam === "one_time"
    ) {
      matchedVariantId = variants.find(
        (v) =>
          v.billingInterval === null ||
          /vitalici|lifetime/i.test(v.name),
      )?.id;
    } else if (
      billingParam === "yearly" ||
      billingParam === "year" ||
      billingParam === "annual"
    ) {
      matchedVariantId = variants.find(
        (v) =>
          v.billingInterval === "year" ||
          /anual|year|annual/i.test(v.name),
      )?.id;
    } else if (billingParam === "monthly" || billingParam === "month") {
      matchedVariantId = variants.find(
        (v) =>
          v.billingInterval === "month" ||
          /mensual|month/i.test(v.name),
      )?.id;
    }
  }
  const renewKeyParam = search.renew?.trim();
  const matchedRenewLicense =
    renewKeyParam && product.licenseEnabled
      ? await db.query.productLicenses.findFirst({
          where: and(
            eq(productLicenses.storeId, store.id),
            eq(productLicenses.productId, product.id),
            eq(productLicenses.licenseKey, renewKeyParam),
          ),
        })
      : undefined;
  const activeRenewLicense =
    matchedRenewLicense && matchedRenewLicense.status !== "revoked"
      ? {
          id: matchedRenewLicense.id,
          licenseKey: matchedRenewLicense.licenseKey,
          expiresAt: matchedRenewLicense.expiresAt,
          seatLimit: matchedRenewLicense.seatLimit,
        }
      : undefined;

  const requestedSeats = Number(search.seats);
  const renewSeatsFallback =
    !Number.isFinite(requestedSeats) &&
    activeRenewLicense?.seatLimit &&
    product.baseSeatLimit !== null &&
    activeRenewLicense.seatLimit > product.baseSeatLimit
      ? activeRenewLicense.seatLimit
      : requestedSeats;
  const initialExtraSeats =
    product.allowExtraSeats &&
    Number.isFinite(renewSeatsFallback) &&
    renewSeatsFallback > (product.baseSeatLimit ?? 0)
      ? Math.min(
          product.maxExtraSeats ?? 100,
          Math.floor(renewSeatsFallback - (product.baseSeatLimit ?? 0)),
        )
      : 0;

  const isEmbedMode = search.embed === "1";

  return (
    <div className="min-h-screen bg-[#fafafa] text-slate-900">
      {!isEmbedMode && (
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            {store.logoUrl ? (
              <img
                src={store.logoUrl}
                alt={store.name}
                className="h-8 w-8 rounded-xl border border-slate-200/80 object-cover shadow-2xs"
              />
            ) : (
              <span
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs"
                style={{
                  backgroundColor: store.primaryColor || "#18181b",
                }}
              >
                {store.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="text-sm font-bold tracking-tight text-slate-900">
              {store.name}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200/70 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {locale === "es" ? "Pago seguro PCI-free" : "PCI-free secure checkout"}
            </span>
            <LanguageToggle initialLocale={locale} />
            <ThemeToggle variant="icon" />
          </div>
        </div>
      </header>
      )}

      <main className={`mx-auto max-w-6xl ${isEmbedMode ? "px-4 py-5 sm:px-5" : "px-4 py-8 sm:px-6 lg:py-12"}`}>
        <CheckoutForm
          locale={locale}
          embedMode={isEmbedMode}
          storeId={store.id}
          storeName={store.name}
          storeColor={store.primaryColor || "#0f766e"}
          storeBaseCurrency={store.defaultCurrency}
          storeWhatsAppNumber={store.whatsappNumber}
          storeCollectTaxId={Boolean(store.collectTaxId)}
          storeFreeShippingThresholdCents={store.freeShippingThresholdCents ?? null}
          currencyRates={parseCurrencyRates(store.currencyRatesJson)}
          product={{
            id: product.id,
            name: product.name,
            description: localizedProductDescription,
            coverUrl: product.coverUrl,
            deliveryType: product.deliveryType,
            stockQuantity: product.stockQuantity,
            shippingCents: product.shippingCents,
            licenseEnabled: product.licenseEnabled,
            baseSeatLimit: product.baseSeatLimit,
            pricingModel: product.pricingModel as
              | "one_time"
              | "subscription"
              | "pwyw",
            billingInterval: product.billingInterval,
            basePriceCents: product.basePriceCents,
            compareAtPriceCents: product.compareAtPriceCents ?? null,
            minPriceCents: product.minPriceCents,
            currency: product.currency,
            allowExtraSeats: product.allowExtraSeats,
            maxExtraSeats: product.maxExtraSeats,
            extraSeatPriceCents: product.extraSeatPriceCents,
            extraSeatLabel: product.extraSeatLabel,
          }}
          variants={variants.map((v) => ({
            id: v.id,
            name: translatedMap.get(v.name.trim()) ?? v.name,
            description:
              translatedMap.get(v.description.trim()) ?? v.description,
            priceCents: v.priceCents,
            currency: v.currency,
            billingInterval: v.billingInterval,
          }))}
          gateways={uniqueGateways.map((g) => {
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
          })}
          paypalClientId={paypalClientId}
          prefillEmail={search.email || ""}
          preselectedVariantId={matchedVariantId || variants[0]?.id || ""}
          initialCurrency={search.currency?.trim().toUpperCase()}
          initialExtraSeats={initialExtraSeats}
          renewLicense={activeRenewLicense}
          orderBump={activeOrderBump}
          reviewsSummary={reviewsSummary}
        />
        <ConversionPixels
          metaPixelId={store.metaPixelId}
          ga4MeasurementId={store.ga4MeasurementId}
          tiktokPixelId={store.tiktokPixelId}
          event="InitiateCheckout"
          valueCents={variants[0]?.priceCents ?? product.basePriceCents}
          currency={variants[0]?.currency ?? product.currency}
          contentName={product.name}
        />
        <div className="mt-10 flex justify-center">
          <PoweredByBadge />
        </div>
      </main>
    </div>
  );
}
