import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, products, stores } from "@/db/schema";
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
  calculateGatewayFeeCents,
  parseGatewayFeeConfig,
} from "@/lib/pricing";

const cartCheckoutSchema = z.object({
  storeId: z.string().min(1),
  gatewayProvider: z.string().min(1),
  customerEmail: z.string().email(),
  customerName: z.string().max(120).optional(),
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

function generateOrderNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `ORD-${stamp}-${suffix}`;
}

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

    // Deduplicate quantities per productId
    const qtyByProductId = new Map<string, number>();
    for (const item of body.items) {
      qtyByProductId.set(
        item.productId,
        (qtyByProductId.get(item.productId) ?? 0) + item.quantity,
      );
    }
    const productIds = Array.from(qtyByProductId.keys());
    const matchedProducts = await db.query.products.findMany({
      where: and(
        eq(products.storeId, store.id),
        eq(products.status, "published"),
        inArray(products.id, productIds),
      ),
    });

    if (matchedProducts.length !== productIds.length) {
      return NextResponse.json(
        { error: "Uno o más productos del carrito ya no están disponibles." },
        { status: 400 },
      );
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

    const preFeeTotalCents = subtotalCents + maxShippingCents;
    const now = new Date().toISOString();
    const orderId = crypto.randomUUID();
    const orderNumber = generateOrderNumber();
    const primaryProduct = matchedProducts[0];

    const summaryLabel =
      cartSnapshot.length === 1
        ? `${cartSnapshot[0].name} (×${cartSnapshot[0].quantity})`
        : `${cartSnapshot[0].name} + ${cartSnapshot.length - 1} más (${totalUnits} artículos)`;

    if (preFeeTotalCents === 0) {
      await db.insert(orders).values({
        id: orderId,
        storeId: store.id,
        orderNumber,
        customerEmail: body.customerEmail.trim().toLowerCase(),
        customerName:
          body.customerName?.trim() || body.shippingAddress?.fullName || "",
        productId: primaryProduct.id,
        variantId: null,
        couponId: null,
        gatewayProvider: "free",
        gatewayMode: "live",
        status: "pending",
        subtotalCents,
        discountCents: 0,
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

      await fulfillPaidOrder({ orderId });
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
      couponId: null,
      gatewayProvider: adapter.metadata.id,
      gatewayMode: context.mode,
      status: "pending",
      subtotalCents,
      discountCents: 0,
      taxCents: 0,
      totalCents: finalTotalCents,
      refundedCents: 0,
      currency: checkoutCurrency,
      extraSeats: 0,
      quantity: totalUnits,
      shippingCents: maxShippingCents,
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
