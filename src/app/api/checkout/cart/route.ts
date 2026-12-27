import { NextResponse } from "next/server";
import { and, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { coupons, orders, products, productVariants, stores } from "@/db/schema";
import type { GatewayProviderId } from "@/gateways/types";
import { requireSession } from "@/lib/auth";
import {
  convertAmountCents,
  getAvailableCheckoutCurrencies,
  parseCurrencyRates,
} from "@/lib/currency";
import { isDemoMode } from "@/lib/demo-mode";
import { getAppUrl } from "@/lib/env";
import { fulfillPaidOrder } from "@/lib/fulfillment.service";
import { loadStoreGatewayRuntime } from "@/lib/gateways.service";
import {
  calculateCheckoutPrice,
  calculateGatewayFeeCents,
  parseGatewayFeeConfig,
} from "@/lib/pricing";
import { generateSecureOrderNumber } from "@/lib/security";

const cartCheckoutSchema = z.object({
  storeId: z.string().min(1),
  gatewayProvider: z.string().min(1),
  customerEmail: z.string().email(),
  customerName: z.string().max(120).optional(),
  couponCode: z.string().max(40).optional(),
  currency: z.string().length(3).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(25),
  shippingAddress: z
    .object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(6).max(40),
      addressLine1: z.string().trim().min(4).max(240),
      city: z.string().trim().min(2).max(100),
      notes: z.string().trim().max(300).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  try {
    const body = cartCheckoutSchema.parse(await request.json());
    const db = await getDb();

    const store = await db.query.stores.findFirst({
      where: eq(stores.id, body.storeId),
    });
    if (!store) {
      return NextResponse.json({ error: "Tienda no encontrada." }, { status: 404 });
    }

    // Deduplicate quantities per productId and enforce per-product max quantity
    const qtyByProductId = new Map<string, number>();
    for (const item of body.items) {
      const nextQty = (qtyByProductId.get(item.productId) ?? 0) + item.quantity;
      if (nextQty > 50) {
        return NextResponse.json(
          { error: "Cantidad máxima por producto en el carrito: 50 unidades." },
          { status: 400 },
        );
      }
      qtyByProductId.set(item.productId, nextQty);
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
        { error: "Uno o más productos del carrito ya no están disponibles." },
        { status: 400 },
      );
    }

    const productsWithVariants = new Set(variantRows.map((v) => v.productId));
    for (const prod of matchedProducts) {
      if (prod.pricingModel !== "one_time") {
        return NextResponse.json(
          {
            error: `"${prod.name}" requiere checkout individual (suscripción o precio flexible).`,
          },
          { status: 400 },
        );
      }
      if (productsWithVariants.has(prod.id)) {
        return NextResponse.json(
          {
            error: `"${prod.name}" tiene variantes y debe comprarse desde su página de producto.`,
          },
          { status: 400 },
        );
      }
    }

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
    let totalUnits = 0;

    const cartSnapshot: Array<{
      productId: string;
      name: string;
      quantity: number;
      unitPriceCents: number;
      deliveryType: string;
    }> = [];

    for (const prod of matchedProducts) {
      const qty = qtyByProductId.get(prod.id) ?? 1;
      const isPhysical = prod.deliveryType === "physical";
      if (isPhysical) {
        hasPhysical = true;
        if (
          prod.stockQuantity !== null &&
          prod.stockQuantity !== undefined &&
          prod.stockQuantity < qty
        ) {
          return NextResponse.json(
            {
              error:
                prod.stockQuantity <= 0
                  ? `"${prod.name}" se encuentra agotado.`
                  : `Solo quedan ${prod.stockQuantity} unidad(es) de "${prod.name}".`,
            },
            { status: 400 },
          );
        }
        const convertedShip =
          (prod.shippingCents ?? 0) > 0
            ? convertAmountCents(
                prod.shippingCents ?? 0,
                prod.currency,
                checkoutCurrency,
                store.defaultCurrency,
                storeRates,
              )
            : 0;
        if (convertedShip > maxShippingCents) {
          maxShippingCents = convertedShip;
        }
      }

      const unitPriceCents = convertAmountCents(
        prod.basePriceCents,
        prod.currency,
        checkoutCurrency,
        store.defaultCurrency,
        storeRates,
      );
      subtotalCents += unitPriceCents * qty;
      totalUnits += qty;
      cartSnapshot.push({
        productId: prod.id,
        name: prod.name,
        quantity: qty,
        unitPriceCents,
        deliveryType: prod.deliveryType,
      });
    }

    if (hasPhysical && !body.shippingAddress) {
      return NextResponse.json(
        { error: "Ingresa tu dirección de envío y teléfono para continuar." },
        { status: 400 },
      );
    }

    // Apply store free-shipping threshold if configured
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
    const effectiveShippingCents =
      hasPhysical && freeThresholdCents > 0 && subtotalCents >= freeThresholdCents
        ? 0
        : maxShippingCents;

    // Validate optional cart coupon
    const cleanCouponCode = body.couponCode?.trim().toUpperCase();
    const coupon = cleanCouponCode
      ? await db.query.coupons.findFirst({
          where: and(
            eq(coupons.storeId, store.id),
            eq(coupons.code, cleanCouponCode),
          ),
        })
      : null;

    let discountCents = 0;
    let appliedCouponId: string | null = null;
    if (cleanCouponCode) {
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
      appliedCouponId = coupon.id;
    }

    const preFeeTotalCents =
      Math.max(0, subtotalCents - discountCents) + effectiveShippingCents;
    const now = new Date().toISOString();
    const orderId = crypto.randomUUID();
    const orderNumber = generateSecureOrderNumber();
    const primaryProduct = matchedProducts[0];

    const summaryLabel =
      cartSnapshot.length === 1
        ? `${cartSnapshot[0].name} (×${cartSnapshot[0].quantity})`
        : `${cartSnapshot[0].name} + ${cartSnapshot.length - 1} más (${totalUnits} artículos)`;

    if (preFeeTotalCents === 0) {
      // Atomically claim coupon usage BEFORE creating $0 cart orders (prevents parallel replay)
      let couponClaimedAtomically = false;
      if (appliedCouponId && coupon) {
        const claimedCoupon = await db
          .update(coupons)
          .set({
            usedCount: sql`${coupons.usedCount} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(coupons.id, coupon.id),
              eq(coupons.active, true),
              or(
                isNull(coupons.maxUses),
                lt(coupons.usedCount, coupons.maxUses),
              ),
            ),
          )
          .returning({ id: coupons.id });
        if (claimedCoupon.length === 0) {
          return NextResponse.json(
            { error: "Este cupón ya alcanzó su límite de usos." },
            { status: 409 },
          );
        }
        couponClaimedAtomically = true;
      }

      // Atomically claim tracked physical stock BEFORE creating $0 cart orders
      // so concurrent requests cannot oversell free physical items.
      const claimedStockItems: Array<{ productId: string; qty: number }> = [];
      for (const prod of matchedProducts) {
        const qty = qtyByProductId.get(prod.id) ?? 1;
        if (
          prod.deliveryType === "physical" &&
          prod.stockQuantity !== null &&
          prod.stockQuantity !== undefined
        ) {
          const claimed = await db
            .update(products)
            .set({
              stockQuantity: sql`${products.stockQuantity} - ${qty}`,
              updatedAt: now,
            })
            .where(
              and(
                eq(products.id, prod.id),
                eq(products.storeId, store.id),
                gte(products.stockQuantity, qty),
              ),
            )
            .returning({ id: products.id });

          if (claimed.length === 0) {
            for (const prev of claimedStockItems) {
              await db
                .update(products)
                .set({
                  stockQuantity: sql`${products.stockQuantity} + ${prev.qty}`,
                  updatedAt: now,
                })
                .where(eq(products.id, prev.productId));
            }
            if (couponClaimedAtomically && coupon) {
              await db
                .update(coupons)
                .set({
                  usedCount: sql`MAX(0, ${coupons.usedCount} - 1)`,
                  updatedAt: now,
                })
                .where(eq(coupons.id, coupon.id));
            }
            return NextResponse.json(
              { error: `"${prod.name}" se encuentra agotado.` },
              { status: 409 },
            );
          }
          claimedStockItems.push({ productId: prod.id, qty });
        }
      }

      await db.insert(orders).values({
        id: orderId,
        storeId: store.id,
        orderNumber,
        customerEmail: body.customerEmail.trim().toLowerCase(),
        customerName:
          body.customerName?.trim() || body.shippingAddress?.fullName || "",
        productId: primaryProduct.id,
        variantId: null,
        couponId: appliedCouponId,
        gatewayProvider: "free",
        gatewayMode: "live",
        status: "pending",
        subtotalCents,
        discountCents,
        taxCents: 0,
        totalCents: 0,
        refundedCents: 0,
        currency: checkoutCurrency,
        extraSeats: 0,
        quantity: totalUnits,
        shippingCents: 0,
        shippingAddressJson: body.shippingAddress
          ? JSON.stringify(body.shippingAddress)
          : null,
        shippingStatus: hasPhysical ? "pending" : null,
        customDataJson: JSON.stringify({
          cart_items: JSON.stringify(cartSnapshot),
        }),
        returnUrl: null,
        createdAt: now,
        updatedAt: now,
      });

      await fulfillPaidOrder({
        orderId,
        couponAlreadyClaimed: couponClaimedAtomically,
        stockAlreadyDeducted: claimedStockItems.length > 0,
      });
      return NextResponse.json({
        flow: "instant",
        orderId,
        orderNumber,
        successUrl: `/order/${orderId}`,
      });
    }

    const { adapter, context } = await loadStoreGatewayRuntime(
      store.id,
      body.gatewayProvider as GatewayProviderId,
    );

    if (context.mode === "sandbox" && !isDemoMode()) {
      const auth = await requireSession().catch(() => null);
      if (!auth || auth.user.id !== store.ownerId) {
        return NextResponse.json(
          {
            error:
              "Este método de pago está en modo pruebas (sandbox) y solo está disponible para el administrador.",
          },
          { status: 403 },
        );
      }
    }

    const rawFeeConfig = parseGatewayFeeConfig(context.publicConfig);
    const convertedFeeFixedCents =
      rawFeeConfig.feeFixedCents > 0
        ? convertAmountCents(
            rawFeeConfig.feeFixedCents,
            store.defaultCurrency,
            checkoutCurrency,
            store.defaultCurrency,
            storeRates,
          )
        : 0;
    const gatewayFeeCents = calculateGatewayFeeCents(preFeeTotalCents, {
      feePercent: rawFeeConfig.feePercent,
      feeFixedCents: convertedFeeFixedCents,
    });
    const finalTotalCents = preFeeTotalCents + gatewayFeeCents;

    await db.insert(orders).values({
      id: orderId,
      storeId: store.id,
      orderNumber,
      customerEmail: body.customerEmail.trim().toLowerCase(),
      customerName:
        body.customerName?.trim() || body.shippingAddress?.fullName || "",
      productId: primaryProduct.id,
      variantId: null,
      couponId: appliedCouponId,
      gatewayProvider: adapter.metadata.id,
      gatewayMode: context.mode,
      status: "pending",
      subtotalCents,
      discountCents,
      taxCents: 0,
      totalCents: finalTotalCents,
      refundedCents: 0,
      currency: checkoutCurrency,
      extraSeats: 0,
      quantity: totalUnits,
      shippingCents: effectiveShippingCents,
      shippingAddressJson: body.shippingAddress
        ? JSON.stringify(body.shippingAddress)
        : null,
      shippingStatus: hasPhysical ? "pending" : null,
      customDataJson: JSON.stringify({
        cart_items: JSON.stringify(cartSnapshot),
        ...(gatewayFeeCents > 0
          ? { gateway_fee_cents: String(gatewayFeeCents) }
          : {}),
      }),
      returnUrl: null,
      createdAt: now,
      updatedAt: now,
    });

    const appUrl = await getAppUrl(request.url);
    const result = await adapter.createCheckout(
      {
        orderId,
        orderNumber,
        storeId: store.id,
        storeName: store.name,
        productName: summaryLabel,
        productDescription: `Pedido de carrito (${totalUnits} artículos) en ${store.name}`,
        pricingModel: "one_time",
        billingInterval: null,
        amountCents: finalTotalCents,
        currency: checkoutCurrency,
        customerEmail: body.customerEmail.trim().toLowerCase(),
        customerName:
          body.customerName?.trim() || body.shippingAddress?.fullName,
        successUrl: `${appUrl}/order/${orderId}?status=success`,
        cancelUrl: `${appUrl}/store/${store.slug}?cancelled=1`,
        webhookUrl: `${appUrl}/api/webhooks/gateway/${adapter.metadata.id}/${store.id}`,
      },
      context,
    );

    await db
      .update(orders)
      .set({
        gatewaySessionId: result.gatewaySessionId,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(orders.id, orderId));

    return NextResponse.json({
      flow: result.flow,
      orderId,
      orderNumber,
      gatewayMode: context.mode,
      gatewaySessionId: result.gatewaySessionId,
      checkoutUrl: result.checkoutUrl,
      formPost: result.formPost,
      instructions: result.instructions,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error en el checkout del carrito.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
