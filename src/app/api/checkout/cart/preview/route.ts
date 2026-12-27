import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { coupons, products, productVariants, stores } from "@/db/schema";
import {
  convertAmountCents,
  getAvailableCheckoutCurrencies,
  parseCurrencyRates,
} from "@/lib/currency";
import { calculateCheckoutPrice } from "@/lib/pricing";

const cartPreviewSchema = z.object({
  storeId: z.string().min(1),
  currency: z.string().length(3).optional(),
  couponCode: z.string().max(40).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(25),
});

export async function POST(request: Request) {
  try {
    const body = cartPreviewSchema.parse(await request.json());
    const db = await getDb();

    const store = await db.query.stores.findFirst({
      where: eq(stores.id, body.storeId),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const qtyByProductId = new Map<string, number>();
    for (const item of body.items) {
      const next = (qtyByProductId.get(item.productId) ?? 0) + item.quantity;
      if (next > 50) {
        return NextResponse.json(
          { error: "Max 50 units per product." },
          { status: 400 },
        );
      }
      qtyByProductId.set(item.productId, next);
    }

    const productIds = Array.from(qtyByProductId.keys());
    const [matchedProducts, variantRows] = await Promise.all([
      db.query.products.findMany({
        where: and(
          eq(products.storeId, store.id),
          eq(products.status, "published"),
          inArray(products.id, productIds),
        ),
      }),
      db
        .select({ productId: productVariants.productId })
        .from(productVariants)
        .where(inArray(productVariants.productId, productIds)),
    ]);

    if (matchedProducts.length !== productIds.length) {
      return NextResponse.json(
        { error: "One or more cart items are no longer available." },
        { status: 400 },
      );
    }

    const productsWithVariants = new Set(variantRows.map((v) => v.productId));
    const storeRates = parseCurrencyRates(store.currencyRatesJson);
    const allowedCurrencies = getAvailableCheckoutCurrencies(
      store.defaultCurrency,
      store.defaultCurrency,
      storeRates,
    );
    const requestedCurrency = body.currency?.trim().toUpperCase();
    const checkoutCurrency =
      requestedCurrency && allowedCurrencies.includes(requestedCurrency)
        ? requestedCurrency
        : store.defaultCurrency.toUpperCase();

    let hasPhysical = false;
    let subtotalCents = 0;
    let maxShippingCents = 0;

    for (const prod of matchedProducts) {
      if (prod.pricingModel !== "one_time" || productsWithVariants.has(prod.id)) {
        return NextResponse.json(
          { error: `"${prod.name}" requires individual checkout.` },
          { status: 400 },
        );
      }
      const qty = qtyByProductId.get(prod.id) ?? 1;
      if (prod.deliveryType === "physical") {
        hasPhysical = true;
        const ship =
          (prod.shippingCents ?? 0) > 0
            ? convertAmountCents(
                prod.shippingCents ?? 0,
                prod.currency,
                checkoutCurrency,
                store.defaultCurrency,
                storeRates,
              )
            : 0;
        if (ship > maxShippingCents) maxShippingCents = ship;
      }
      const unitCents = convertAmountCents(
        prod.basePriceCents,
        prod.currency,
        checkoutCurrency,
        store.defaultCurrency,
        storeRates,
      );
      subtotalCents += unitCents * qty;
    }

    const freeThresholdCents =
      store.freeShippingThresholdCents && store.freeShippingThresholdCents > 0
        ? convertAmountCents(
            store.freeShippingThresholdCents,
            store.defaultCurrency,
            checkoutCurrency,
            store.defaultCurrency,
            storeRates,
          )
        : 0;
    const freeShippingUnlocked = Boolean(
      hasPhysical && freeThresholdCents > 0 && subtotalCents >= freeThresholdCents,
    );
    const effectiveShippingCents = freeShippingUnlocked ? 0 : maxShippingCents;

    const cleanCode = body.couponCode?.trim().toUpperCase();
    let discountCents = 0;
    let appliedCode: string | null = null;

    if (cleanCode) {
      const coupon = await db.query.coupons.findFirst({
        where: and(eq(coupons.storeId, store.id), eq(coupons.code, cleanCode)),
      });
      if (!coupon) {
        return NextResponse.json(
          { error: "El código de descuento no existe." },
          { status: 400 },
        );
      }
      if (coupon.productId && !qtyByProductId.has(coupon.productId)) {
        return NextResponse.json(
          { error: "Este cupón no aplica a los productos de tu carrito." },
          { status: 400 },
        );
      }
      const couponBaseCents = coupon.productId
        ? (() => {
            const p = matchedProducts.find((m) => m.id === coupon.productId)!;
            const qty = qtyByProductId.get(p.id) ?? 1;
            return (
              convertAmountCents(
                p.basePriceCents,
                p.currency,
                checkoutCurrency,
                store.defaultCurrency,
                storeRates,
              ) * qty
            );
          })()
        : subtotalCents;

      const calc = calculateCheckoutPrice({
        pricingModel: "one_time",
        basePriceCents: couponBaseCents,
        currency: checkoutCurrency,
        productId: coupon.productId ?? matchedProducts[0].id,
        coupon: {
          type: coupon.type as "percent" | "fixed",
          value: coupon.value,
          currency: coupon.currency,
          productId: coupon.productId,
          maxUses: coupon.maxUses,
          usedCount: coupon.usedCount,
          startsAt: coupon.startsAt,
          expiresAt: coupon.expiresAt,
          active: coupon.active,
        },
      });
      if (!calc.couponApplied) {
        return NextResponse.json(
          { error: calc.couponError || "Cupón inválido." },
          { status: 400 },
        );
      }
      discountCents = calc.discountCents;
      appliedCode = cleanCode;
    }

    const totalCents = Math.max(0, subtotalCents - discountCents) + effectiveShippingCents;
    return NextResponse.json({
      subtotalCents,
      discountCents,
      shippingCents: effectiveShippingCents,
      freeShippingThresholdCents: freeThresholdCents || null,
      freeShippingUnlocked,
      totalCents,
      currency: checkoutCurrency,
      couponCode: appliedCode,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not preview cart.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
