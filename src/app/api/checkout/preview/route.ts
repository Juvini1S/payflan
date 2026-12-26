import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { coupons, products, productVariants, stores } from "@/db/schema";
import {
  convertAmountCents,
  getAvailableCheckoutCurrencies,
  parseCurrencyRates,
} from "@/lib/currency";
import { calculateCheckoutPrice } from "@/lib/pricing";
import { computeOrderBumpPrices } from "@/lib/order-bump";

const previewSchema = z.object({
  storeId: z.string().min(1),
  productId: z.string().min(1),
  variantId: z.string().optional(),
  couponCode: z.string().max(40).optional(),
  customAmountCents: z.number().int().min(0).optional(),
  extraSeats: z.number().int().min(0).max(1000).default(0),
  currency: z.string().length(3).optional(),
  includeOrderBump: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    const body = previewSchema.parse(await request.json());
    const db = await getDb();

    const product = await db.query.products.findFirst({
      where: and(
        eq(products.id, body.productId),
        eq(products.storeId, body.storeId),
      ),
    });
    if (!product || product.status !== "published") {
      return NextResponse.json(
        { error: "Product not available." },
        { status: 404 },
      );
    }

    if (
      product.allowExtraSeats &&
      product.maxExtraSeats !== null &&
      body.extraSeats > product.maxExtraSeats
    ) {
      return NextResponse.json(
        {
          error: `Este producto permite máximo ${product.maxExtraSeats} cuentas/asientos extra.`,
        },
        { status: 400 },
      );
    }

    const variant = body.variantId
      ? await db.query.productVariants.findFirst({
          where: and(
            eq(productVariants.id, body.variantId),
            eq(productVariants.productId, product.id),
          ),
        })
      : null;

    const cleanCode = body.couponCode?.trim().toUpperCase();
    const coupon = cleanCode
      ? await db.query.coupons.findFirst({
          where: and(
            eq(coupons.storeId, body.storeId),
            eq(coupons.code, cleanCode),
          ),
        })
      : null;

    if (cleanCode && !coupon) {
      return NextResponse.json(
        { error: "El código de descuento no existe." },
        { status: 400 },
      );
    }

    const effectiveBillingInterval = (
      variant ? variant.billingInterval : product.billingInterval
    ) as "month" | "year" | null;
    const effectivePricingModel =
      product.pricingModel === "subscription" && effectiveBillingInterval === null
        ? "one_time"
        : (product.pricingModel as "one_time" | "subscription" | "pwyw");
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, body.storeId),
    });
    const storeRates = parseCurrencyRates(store?.currencyRatesJson);
    const storeBaseCurrency = store?.defaultCurrency || product.currency;
    const sourceCurrency = (variant?.currency ?? product.currency).toUpperCase();
    const allowedCurrencies = getAvailableCheckoutCurrencies(
      sourceCurrency,
      storeBaseCurrency,
      storeRates,
    );
    const requestedCurrency = body.currency?.trim().toUpperCase();
    const checkoutCurrency =
      requestedCurrency && allowedCurrencies.includes(requestedCurrency)
        ? requestedCurrency
        : sourceCurrency;

    const rawBasePriceCents = variant?.priceCents ?? product.basePriceCents;
    const rawExtraSeatPriceCents =
      product.billingInterval !== "year" && effectiveBillingInterval === "year"
        ? product.extraSeatPriceCents * 10
        : product.extraSeatPriceCents;

    const pricing = calculateCheckoutPrice({
      pricingModel: effectivePricingModel,
      basePriceCents: convertAmountCents(
        rawBasePriceCents,
        sourceCurrency,
        checkoutCurrency,
        storeBaseCurrency,
        storeRates,
      ),
      minPriceCents: convertAmountCents(
        product.minPriceCents,
        product.currency,
        checkoutCurrency,
        storeBaseCurrency,
        storeRates,
      ),
      customAmountCents: body.customAmountCents,
      currency: checkoutCurrency,
      extraSeats: body.extraSeats,
      extraSeatPriceCents: convertAmountCents(
        rawExtraSeatPriceCents,
        product.currency,
        checkoutCurrency,
        storeBaseCurrency,
        storeRates,
      ),
      allowExtraSeats: product.allowExtraSeats,
      coupon: coupon
        ? {
            type: coupon.type as "percent" | "fixed",
            value: coupon.value,
            currency: coupon.currency,
            productId: coupon.productId,
            maxUses: coupon.maxUses,
            usedCount: coupon.usedCount,
            startsAt: coupon.startsAt,
            expiresAt: coupon.expiresAt,
            active: coupon.active,
          }
        : null,
      productId: product.id,
    });

    if (cleanCode && !pricing.couponApplied) {
      return NextResponse.json(
        { error: pricing.couponError || "Cupón inválido." },
        { status: 400 },
      );
    }

    let orderBumpCents = 0;
    if (
      body.includeOrderBump &&
      effectivePricingModel !== "subscription" &&
      product.orderBumpProductId &&
      product.orderBumpProductId !== product.id
    ) {
      const bumpProduct = await db.query.products.findFirst({
        where: and(
          eq(products.id, product.orderBumpProductId),
          eq(products.storeId, body.storeId),
          eq(products.status, "published"),
        ),
      });
      if (bumpProduct && bumpProduct.pricingModel === "one_time") {
        const computed = computeOrderBumpPrices({
          bumpBasePriceCents: bumpProduct.basePriceCents,
          bumpCurrency: bumpProduct.currency,
          overridePriceCents: product.orderBumpPriceCents,
          mainProductCurrency: product.currency,
          checkoutCurrency,
          storeBaseCurrency,
          currencyRates: storeRates,
        });
        orderBumpCents = computed.priceCents;
      }
    }

    return NextResponse.json({
      pricing,
      orderBumpCents,
      couponCode: pricing.couponApplied ? cleanCode : null,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo calcular el total.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
