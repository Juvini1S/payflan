import { NextResponse } from "next/server";
import { and, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  coupons,
  customers,
  orders,
  productLicenses,
  products,
  productVariants,
  stores,
} from "@/db/schema";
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
  validateReturnUrl,
} from "@/lib/pricing";
import { computeOrderBumpPrices } from "@/lib/order-bump";
import {
  generateSecureOrderNumber,
  sanitizeCheckoutCustomData,
} from "@/lib/security";

const checkoutSchema = z.object({
  storeId: z.string().min(1),
  productId: z.string().min(1),
  variantId: z.string().optional(),
  gatewayProvider: z.string().min(1),
  customerEmail: z.string().email(),
  customerName: z.string().max(120).optional(),
  couponCode: z.string().max(40).optional(),
  customAmountCents: z.number().int().min(0).optional(),
  extraSeats: z.number().int().min(0).max(1000).default(0),
  quantity: z.number().int().min(1).max(100).default(1),
  shippingAddress: z
    .object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(6).max(40),
      addressLine1: z.string().trim().min(4).max(240),
      city: z.string().trim().min(2).max(100),
      notes: z.string().trim().max(300).optional(),
    })
    .optional(),
  currency: z.string().length(3).optional(),
  includeOrderBump: z.boolean().default(false),
  returnUrl: z.string().optional(),
  customData: z.record(z.string().max(40), z.string().max(200)).optional(),
});

export async function POST(request: Request) {
  try {
    const body = checkoutSchema.parse(await request.json());
    const db = await getDb();

    const store = await db.query.stores.findFirst({
      where: eq(stores.id, body.storeId),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const product = await db.query.products.findFirst({
      where: and(
        eq(products.id, body.productId),
        eq(products.storeId, store.id),
      ),
    });
    if (!product || product.status !== "published") {
      return NextResponse.json(
        { error: "Product is not available for purchase." },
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

    const coupon = body.couponCode
      ? await db.query.coupons.findFirst({
          where: and(
            eq(coupons.storeId, store.id),
            eq(coupons.code, body.couponCode.trim().toUpperCase()),
          ),
        })
      : null;

    const effectiveBillingInterval = (
      variant ? variant.billingInterval : product.billingInterval
    ) as "month" | "year" | null;
    const effectivePricingModel =
      product.pricingModel === "subscription" && effectiveBillingInterval === null
        ? "one_time"
        : (product.pricingModel as "one_time" | "subscription" | "pwyw");
    const storeRates = parseCurrencyRates(store.currencyRatesJson);
    const sourceCurrency = (variant?.currency ?? product.currency).toUpperCase();
    const allowedCurrencies = getAvailableCheckoutCurrencies(
      sourceCurrency,
      store.defaultCurrency,
      storeRates,
    );
    const requestedCurrency = body.currency?.trim().toUpperCase();
    const checkoutCurrency =
      requestedCurrency && allowedCurrencies.includes(requestedCurrency)
        ? requestedCurrency
        : sourceCurrency;

    const isPhysical = product.deliveryType === "physical";
    const quantity = isPhysical ? body.quantity : 1;

    if (isPhysical) {
      if (
        product.stockQuantity !== null &&
        product.stockQuantity !== undefined &&
        product.stockQuantity < quantity
      ) {
        return NextResponse.json(
          {
            error:
              product.stockQuantity <= 0
                ? "Este producto se encuentra agotado."
                : `Solo quedan ${product.stockQuantity} unidad(es) disponibles.`,
          },
          { status: 400 },
        );
      }
      if (!body.shippingAddress) {
        return NextResponse.json(
          { error: "Ingresa tu dirección de envío y teléfono para continuar." },
          { status: 400 },
        );
      }
    }

    const rawBasePriceCents = (variant?.priceCents ?? product.basePriceCents) * quantity;
    const rawExtraSeatPriceCents =
      product.billingInterval !== "year" && effectiveBillingInterval === "year"
        ? product.extraSeatPriceCents * 10
        : product.extraSeatPriceCents;

    const convertedBasePriceCents = convertAmountCents(
      rawBasePriceCents,
      sourceCurrency,
      checkoutCurrency,
      store.defaultCurrency,
      storeRates,
    );
    const convertedMinPriceCents = convertAmountCents(
      product.minPriceCents,
      product.currency,
      checkoutCurrency,
      store.defaultCurrency,
      storeRates,
    );
    const convertedExtraSeatPriceCents = convertAmountCents(
      rawExtraSeatPriceCents,
      product.currency,
      checkoutCurrency,
      store.defaultCurrency,
      storeRates,
    );

    const pricing = calculateCheckoutPrice({
      pricingModel: effectivePricingModel,
      basePriceCents: convertedBasePriceCents,
      minPriceCents: convertedMinPriceCents,
      customAmountCents: body.customAmountCents,
      currency: checkoutCurrency,
      extraSeats: body.extraSeats,
      extraSeatPriceCents: convertedExtraSeatPriceCents,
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

    if (body.couponCode && !pricing.couponApplied) {
      return NextResponse.json(
        { error: pricing.couponError || "Invalid coupon code." },
        { status: 400 },
      );
    }

    const allowedDomains = JSON.parse(
      store.allowedRedirectDomainsJson || "[]",
    ) as string[];
    const validatedReturnUrl = validateReturnUrl(
      body.returnUrl,
      allowedDomains,
      process.env.NODE_ENV !== "production",
    );

    const now = new Date().toISOString();
    const orderId = crypto.randomUUID();
    const orderNumber = generateSecureOrderNumber();
    const normalizedCustomerEmail = body.customerEmail.trim().toLowerCase();

    // Sanitize buyer-supplied customData and strip all reserved internal keys
    const safeCustomData = sanitizeCheckoutCustomData(body.customData);
    const requestedRenewId = body.customData?.renew_license_id?.trim();
    if (requestedRenewId) {
      const candidateLic = await db.query.productLicenses.findFirst({
        where: and(
          eq(productLicenses.id, requestedRenewId),
          eq(productLicenses.storeId, store.id),
          eq(productLicenses.productId, product.id),
        ),
      });
      if (candidateLic) {
        const licCustomer = await db.query.customers.findFirst({
          where: eq(customers.id, candidateLic.customerId),
        });
        if (
          licCustomer &&
          licCustomer.email.trim().toLowerCase() === normalizedCustomerEmail
        ) {
          safeCustomData.renew_license_id = candidateLic.id;
        }
      }
    }

    // Resolve optional server-side Order Bump (only on non-subscription checkouts)
    let bumpProduct: typeof products.$inferSelect | null = null;
    let bumpPriceCents = 0;
    let bumpOriginalPriceCents = 0;
    if (
      body.includeOrderBump &&
      effectivePricingModel !== "subscription" &&
      product.orderBumpProductId &&
      product.orderBumpProductId !== product.id
    ) {
      const candidateBump = await db.query.products.findFirst({
        where: and(
          eq(products.id, product.orderBumpProductId),
          eq(products.storeId, store.id),
          eq(products.status, "published"),
        ),
      });
      if (!candidateBump || candidateBump.pricingModel !== "one_time") {
        return NextResponse.json(
          { error: "La oferta adicional seleccionada ya no está disponible." },
          { status: 400 },
        );
      }
      if (
        candidateBump.deliveryType === "physical" &&
        candidateBump.stockQuantity !== null &&
        candidateBump.stockQuantity !== undefined &&
        candidateBump.stockQuantity < 1
      ) {
        return NextResponse.json(
          { error: `La oferta adicional "${candidateBump.name}" está agotada.` },
          { status: 400 },
        );
      }
      const computedBump = computeOrderBumpPrices({
        bumpBasePriceCents: candidateBump.basePriceCents,
        bumpCurrency: candidateBump.currency,
        overridePriceCents: product.orderBumpPriceCents,
        mainProductCurrency: product.currency,
        checkoutCurrency,
        storeBaseCurrency: store.defaultCurrency,
        currencyRates: storeRates,
      });
      bumpProduct = candidateBump;
      bumpPriceCents = computedBump.priceCents;
      bumpOriginalPriceCents = computedBump.originalPriceCents;
    }

    const isBumpPhysical = bumpProduct?.deliveryType === "physical";
    const requiresShipping = isPhysical || isBumpPhysical;

    if (requiresShipping && !body.shippingAddress) {
      return NextResponse.json(
        { error: "Ingresa tu dirección de envío y teléfono para continuar." },
        { status: 400 },
      );
    }

    if (bumpProduct) {
      safeCustomData.order_bump = JSON.stringify({
        productId: bumpProduct.id,
        name: bumpProduct.name,
        priceCents: bumpPriceCents,
        originalPriceCents: bumpOriginalPriceCents,
        deliveryType: bumpProduct.deliveryType,
      });
    }

    const mainShippingCents =
      isPhysical && (product.shippingCents ?? 0) > 0
        ? convertAmountCents(
            product.shippingCents ?? 0,
            product.currency,
            checkoutCurrency,
            store.defaultCurrency,
            storeRates,
          )
        : 0;
    const bumpShippingCents =
      isBumpPhysical && (bumpProduct?.shippingCents ?? 0) > 0
        ? convertAmountCents(
            bumpProduct!.shippingCents ?? 0,
            bumpProduct!.currency,
            checkoutCurrency,
            store.defaultCurrency,
            storeRates,
          )
        : 0;
    const freeShipThresholdCents =
      store.freeShippingThresholdCents && store.freeShippingThresholdCents > 0
        ? convertAmountCents(
            store.freeShippingThresholdCents,
            store.defaultCurrency,
            checkoutCurrency,
            store.defaultCurrency,
            storeRates,
          )
        : 0;
    const rawCombinedShippingCents = Math.max(mainShippingCents, bumpShippingCents);
    const convertedShippingCents =
      requiresShipping &&
      freeShipThresholdCents > 0 &&
      pricing.subtotalCents + bumpPriceCents >= freeShipThresholdCents
        ? 0
        : rawCombinedShippingCents;
    const preFeeTotalCents =
      pricing.totalCents + bumpPriceCents + convertedShippingCents;

    // Handle 100% discounted or free products instantly
    if (preFeeTotalCents === 0) {
      let couponClaimedAtomically = false;
      if (pricing.couponApplied && coupon) {
        // Atomic conditional UPDATE prevents parallel POST replay race conditions (TOCTOU)
        const claimed = await db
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

        if (claimed.length === 0) {
          return NextResponse.json(
            { error: "Este cupón ya alcanzó su límite de usos." },
            { status: 409 },
          );
        }
        couponClaimedAtomically = true;
      }

      let stockClaimedAtomically = false;
      if (
        isPhysical &&
        product.stockQuantity !== null &&
        product.stockQuantity !== undefined
      ) {
        const claimedStock = await db
          .update(products)
          .set({
            stockQuantity: sql`${products.stockQuantity} - ${quantity}`,
            updatedAt: now,
          })
          .where(
            and(
              eq(products.id, product.id),
              eq(products.storeId, store.id),
              gte(products.stockQuantity, quantity),
            ),
          )
          .returning({ id: products.id });

        if (claimedStock.length === 0) {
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
            { error: "Este producto se encuentra agotado." },
            { status: 409 },
          );
        }
        stockClaimedAtomically = true;
      }

      if (
        isBumpPhysical &&
        bumpProduct &&
        bumpProduct.stockQuantity !== null &&
        bumpProduct.stockQuantity !== undefined
      ) {
        const claimedBumpStock = await db
          .update(products)
          .set({
            stockQuantity: sql`${products.stockQuantity} - 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(products.id, bumpProduct.id),
              eq(products.storeId, store.id),
              gte(products.stockQuantity, 1),
            ),
          )
          .returning({ id: products.id });

        if (claimedBumpStock.length === 0) {
          if (stockClaimedAtomically) {
            await db
              .update(products)
              .set({
                stockQuantity: sql`${products.stockQuantity} + ${quantity}`,
                updatedAt: now,
              })
              .where(eq(products.id, product.id));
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
            { error: `La oferta adicional "${bumpProduct.name}" está agotada.` },
            { status: 409 },
          );
        }
        stockClaimedAtomically = true;
      }

      await db.insert(orders).values({
        id: orderId,
        storeId: store.id,
        orderNumber,
        customerEmail: body.customerEmail.trim().toLowerCase(),
        customerName:
          body.customerName?.trim() || body.shippingAddress?.fullName || "",
        productId: product.id,
        variantId: variant?.id ?? null,
        couponId: pricing.couponApplied ? (coupon?.id ?? null) : null,
        gatewayProvider: "free",
        gatewayMode: "live",
        status: "pending",
        subtotalCents: pricing.subtotalCents + bumpPriceCents,
        discountCents: pricing.discountCents,
        taxCents: 0,
        totalCents: 0,
        refundedCents: 0,
        currency: pricing.currency,
        extraSeats: body.extraSeats,
        quantity,
        shippingCents: 0,
        shippingAddressJson: body.shippingAddress
          ? JSON.stringify(body.shippingAddress)
          : null,
        shippingStatus: requiresShipping ? "pending" : null,
        customDataJson: JSON.stringify(safeCustomData),
        returnUrl: validatedReturnUrl ?? product.redirectUrl ?? null,
        createdAt: now,
        updatedAt: now,
      });

      const fulfilled = await fulfillPaidOrder({
        orderId,
        couponAlreadyClaimed: couponClaimedAtomically,
        stockAlreadyDeducted: stockClaimedAtomically,
      });
      return NextResponse.json({
        flow: "instant",
        orderId,
        orderNumber,
        licenseKey: fulfilled.license?.licenseKey ?? null,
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
            pricing.currency,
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
      productId: product.id,
      variantId: variant?.id ?? null,
      couponId: pricing.couponApplied ? (coupon?.id ?? null) : null,
      gatewayProvider: adapter.metadata.id,
      gatewayMode: context.mode,
      status: "pending",
      subtotalCents: pricing.subtotalCents + bumpPriceCents,
      discountCents: pricing.discountCents,
      taxCents: 0,
      totalCents: finalTotalCents,
      refundedCents: 0,
      currency: pricing.currency,
      extraSeats: body.extraSeats,
      quantity,
      shippingCents: convertedShippingCents,
      shippingAddressJson: body.shippingAddress
        ? JSON.stringify(body.shippingAddress)
        : null,
      shippingStatus: requiresShipping ? "pending" : null,
      customDataJson: JSON.stringify({
        ...safeCustomData,
        ...(gatewayFeeCents > 0
          ? { gateway_fee_cents: String(gatewayFeeCents) }
          : {}),
      }),
      returnUrl: validatedReturnUrl ?? product.redirectUrl ?? null,
      createdAt: now,
      updatedAt: now,
    });

    const appUrl = await getAppUrl(request.url);
    const baseProductLabel = variant
      ? `${product.name} — ${variant.name}`
      : product.name;
    const checkoutProductLabel = bumpProduct
      ? `${baseProductLabel} + ${bumpProduct.name}`
      : baseProductLabel;
    const result = await adapter.createCheckout(
      {
        orderId,
        orderNumber,
        storeId: store.id,
        storeName: store.name,
        productName: checkoutProductLabel,
        productDescription: product.description,
        pricingModel: effectivePricingModel,
        billingInterval: effectiveBillingInterval,
        amountCents: finalTotalCents,
        currency: pricing.currency,
        customerEmail: body.customerEmail.trim().toLowerCase(),
        customerName: body.customerName?.trim(),
        successUrl: `${appUrl}/order/${orderId}?status=success`,
        cancelUrl: `${appUrl}/buy/${product.slug}?cancelled=1`,
        webhookUrl: `${appUrl}/api/webhooks/gateway/${adapter.metadata.id}/${store.id}`,
        metadata: body.customData,
      },
      context,
    );

    await db
      .update(orders)
      .set({
        gatewaySessionId: result.gatewaySessionId,
        status:
          result.flow === "manual_instructions"
            ? "awaiting_verification"
            : "pending",
        updatedAt: new Date().toISOString(),
      })
      .where(eq(orders.id, orderId));

    const rawResult = result.raw as
      | { variant?: { id?: string }; plan?: { id?: string }; plan_id?: string }
      | undefined;
    const gatewayPlanId =
      rawResult?.variant?.id || rawResult?.plan?.id || rawResult?.plan_id;

    return NextResponse.json({
      orderId,
      orderNumber,
      flow: result.flow,
      gatewayMode: context.mode,
      gatewaySessionId: result.gatewaySessionId,
      gatewayPlanId,
      checkoutUrl: result.checkoutUrl,
      formPost: result.formPost,
      instructions: result.instructions,
      pricing,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Checkout failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
