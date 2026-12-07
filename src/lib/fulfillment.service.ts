import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  coupons,
  customers,
  orders,
  productLicenses,
  products,
  productVariants,
  stores,
  subscriptions,
} from "@/db/schema";
import { generateLicenseKey, sha256Hex } from "./crypto";
import { sendOrderReceiptEmail } from "./email.service";
import { getEnv } from "./env";
import {
  PLATFORM_PRO_FEATURES,
  signPlatformLicense,
} from "./platform-license";
import { dispatchStoreWebhooks } from "./webhooks.service";

export interface FulfillOrderInput {
  orderId: string;
  gatewayPaymentId?: string;
  gatewaySubscriptionId?: string;
}

/**
 * Idempotently fulfills a paid order:
 * - Marks order as `paid`
 * - Upserts customer record
 * - Increments coupon usage
 * - Creates subscription record (if recurring)
 * - Issues product license key (if licenseEnabled)
 * - Dispatches signed outbound webhooks
 */
export async function fulfillPaidOrder(input: FulfillOrderInput) {
  const db = await getDb();
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, input.orderId),
  });
  if (!order) {
    throw new Error(`Order ${input.orderId} not found.`);
  }

  // Idempotent guard
  if (order.status === "paid") {
    const existingLicense = await db.query.productLicenses.findFirst({
      where: eq(productLicenses.orderId, order.id),
    });
    return { order, license: existingLicense ?? null, alreadyFulfilled: true };
  }

  const now = new Date().toISOString();
  const normalizedEmail = order.customerEmail.trim().toLowerCase();

  // Upsert customer
  let customer = await db.query.customers.findFirst({
    where: and(
      eq(customers.storeId, order.storeId),
      eq(customers.email, normalizedEmail),
    ),
  });
  if (!customer) {
    const customerId = crypto.randomUUID();
    await db.insert(customers).values({
      id: customerId,
      storeId: order.storeId,
      email: normalizedEmail,
      name: order.customerName || normalizedEmail.split("@")[0],
      metadataJson: "{}",
      createdAt: now,
      updatedAt: now,
    });
    customer = await db.query.customers.findFirst({
      where: eq(customers.id, customerId),
    });
  }
  if (!customer) throw new Error("Failed to create customer record.");

  // Update order status
  await db
    .update(orders)
    .set({
      customerId: customer.id,
      status: "paid",
      gatewayPaymentId: input.gatewayPaymentId ?? order.gatewayPaymentId,
      paidAt: now,
      updatedAt: now,
    })
    .where(eq(orders.id, order.id));

  // Increment coupon usage
  if (order.couponId) {
    await db
      .update(coupons)
      .set({
        usedCount: sql`${coupons.usedCount} + 1`,
        updatedAt: now,
      })
      .where(eq(coupons.id, order.couponId));
  }

  const product = await db.query.products.findFirst({
    where: eq(products.id, order.productId),
  });
  const variant = order.variantId
    ? await db.query.productVariants.findFirst({
        where: eq(productVariants.id, order.variantId),
      })
    : null;

  // Create subscription if recurring
  let subscriptionId: string | null = null;
  let currentPeriodEnd: string | null = null;
  const resolvedInterval =
    variant?.billingInterval ?? product?.billingInterval ?? null;
  if (product?.pricingModel === "subscription" && input.gatewaySubscriptionId) {
    subscriptionId = crypto.randomUUID();
    const interval = resolvedInterval ?? "month";
    const periodEnd = new Date();
    if (interval === "year") {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }
    currentPeriodEnd = periodEnd.toISOString();
    await db.insert(subscriptions).values({
      id: subscriptionId,
      storeId: order.storeId,
      customerId: customer.id,
      productId: order.productId,
      variantId: order.variantId,
      orderId: order.id,
      gatewayProvider: order.gatewayProvider,
      gatewayMode: order.gatewayMode,
      gatewaySubscriptionId: input.gatewaySubscriptionId,
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd,
      cancelAtPeriodEnd: false,
      createdAt: now,
      updatedAt: now,
    });

    await dispatchStoreWebhooks(order.storeId, "subscription.created", {
      subscriptionId,
      orderId: order.id,
      customerEmail: normalizedEmail,
      productId: order.productId,
      billingInterval: interval,
      currentPeriodEnd,
    });
  }

  // Generate product license key if enabled
  let issuedLicense: typeof productLicenses.$inferSelect | null = null;
  if (product?.licenseEnabled) {
    const baseLimit = variant?.seatLimit ?? product.baseSeatLimit ?? null;
    const seatLimit =
      baseLimit === null ? null : baseLimit + Math.max(0, order.extraSeats);
    const licenseId = crypto.randomUUID();
    const prefix =
      (product.licensePrefix || "PAY")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8) || "PAY";

    let licenseKey = generateLicenseKey(prefix, product.licensePlan);

    // Optional vendor autopilot: sign an Ed25519 Payments Pro token (`PAYLIC1...`)
    if (product.licenseFormat === "ed25519_pro") {
      const issuerPrivateKey = await getEnv("LICENSE_ISSUER_PRIVATE_KEY");
      if (issuerPrivateKey) {
        licenseKey = await signPlatformLicense(
          {
            key: generateLicenseKey("PRO"),
            plan: "pro",
            email: normalizedEmail,
            features: [...PLATFORM_PRO_FEATURES],
            maxStores: seatLimit,
            issuedAt: now,
            expiresAt: null,
          },
          issuerPrivateKey,
        );
      }
    }

    const licenseKeyHash = await sha256Hex(licenseKey);

    await db.insert(productLicenses).values({
      id: licenseId,
      storeId: order.storeId,
      productId: order.productId,
      variantId: order.variantId,
      orderId: order.id,
      subscriptionId,
      customerId: customer.id,
      licenseKey,
      licenseKeyHash,
      status: "active",
      seatLimit,
      expiresAt: null,
      createdAt: now,
      updatedAt: now,
    });

    issuedLicense =
      (await db.query.productLicenses.findFirst({
        where: eq(productLicenses.id, licenseId),
      })) ?? null;

    await dispatchStoreWebhooks(order.storeId, "license.created", {
      licenseId,
      licenseKey,
      licenseKeyHash,
      licensePrefix: prefix,
      orderId: order.id,
      orderNumber: order.orderNumber,
      productId: order.productId,
      externalProductId: product.externalProductId ?? null,
      licensePlan: product.licensePlan ?? null,
      seatLimit,
      customerEmail: normalizedEmail,
      customerName: customer.name,
    });
  }

  const updatedOrder = await db.query.orders.findFirst({
    where: eq(orders.id, order.id),
  });
  const store = await db.query.stores.findFirst({
    where: eq(stores.id, order.storeId),
  });

  await Promise.allSettled([
    dispatchStoreWebhooks(order.storeId, "order.paid", {
      orderId: order.id,
      orderNumber: order.orderNumber,
      totalCents: order.totalCents,
      currency: order.currency,
      gatewayProvider: order.gatewayProvider,
      customerEmail: normalizedEmail,
      customerName: customer.name,
      productId: order.productId,
      externalProductId: product?.externalProductId ?? null,
      licensePlan: product?.licensePlan ?? null,
      licensePrefix: product?.licensePrefix ?? "PAY",
      seatLimit: issuedLicense?.seatLimit ?? null,
      variantId: order.variantId,
      pricingModel: product?.pricingModel ?? "one_time",
      billingInterval: resolvedInterval,
      currentPeriodEnd,
      subscriptionId,
      licenseKey: issuedLicense?.licenseKey ?? null,
      licenseKeyHash: issuedLicense?.licenseKeyHash ?? null,
    }),
    sendOrderReceiptEmail({
      toEmail: normalizedEmail,
      customerName: customer.name,
      storeName: store?.name || "Payments Store",
      supportEmail: store?.supportEmail,
      orderId: order.id,
      orderNumber: order.orderNumber,
      productName: variant
        ? `${product?.name || "Producto"} — ${variant.name}`
        : product?.name || "Producto",
      totalCents: order.totalCents,
      currency: order.currency,
      licenseKey: issuedLicense?.licenseKey ?? null,
    }),
  ]);

  return {
    order: updatedOrder ?? order,
    license: issuedLicense,
    alreadyFulfilled: false,
  };
}
