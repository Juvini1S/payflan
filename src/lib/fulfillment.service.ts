import "server-only";

import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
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
import { parseEmailCustomization } from "./email-templates";
import { getEnv } from "./env";
import {
  PLATFORM_PRO_FEATURES,
  signPlatformLicense,
} from "./platform-license";
import { hasPlatformProFeature } from "./platform-license.service";
import { formatMoney } from "./pricing";
import { parseOrderBumpSnapshot } from "./order-bump";
import { sendStoreTelegramAlert } from "./telegram.service";
import { recordIssuedProLicense } from "./issued-pro-licenses.service";
import { dispatchStoreWebhooks } from "./webhooks.service";

export interface FulfillOrderInput {
  orderId: string;
  gatewayPaymentId?: string;
  gatewaySubscriptionId?: string;
  couponAlreadyClaimed?: boolean;
  stockAlreadyDeducted?: boolean;
}

/**
 * Computes license expiration with 3-day billing grace period
 * (33 days for monthly, 368 days for yearly), extending from baseIso if still in the future.
 */
export function computeSubscriptionGraceExpiry(
  interval: "month" | "year",
  baseIso?: string | null,
): string {
  const nowMs = Date.now();
  const baseMs = baseIso ? Date.parse(baseIso) : NaN;
  const startMs = Number.isFinite(baseMs) && baseMs > nowMs ? baseMs : nowMs;
  const days = interval === "year" ? 368 : 33;
  return new Date(startMs + days * 24 * 60 * 60 * 1000).toISOString();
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
    // Backfill subscription row if initial fulfillment happened before gatewaySubscriptionId arrived
    if (input.gatewaySubscriptionId && order.customerId) {
      const existingSub = await db.query.subscriptions.findFirst({
        where: eq(subscriptions.gatewaySubscriptionId, input.gatewaySubscriptionId),
      });
      if (!existingSub) {
        const [prod, vari] = await Promise.all([
          db.query.products.findFirst({ where: eq(products.id, order.productId) }),
          order.variantId
            ? db.query.productVariants.findFirst({ where: eq(productVariants.id, order.variantId) })
            : Promise.resolve(null),
        ]);
        const resolvedInt = (vari ? vari.billingInterval : prod?.billingInterval) as
          | "month"
          | "year"
          | null;
        if (prod?.pricingModel === "subscription" && resolvedInt) {
          const backfillNow = new Date().toISOString();
          const periodEnd = new Date();
          if (resolvedInt === "year") {
            periodEnd.setFullYear(periodEnd.getFullYear() + 1);
          } else {
            periodEnd.setMonth(periodEnd.getMonth() + 1);
          }
          const subId = crypto.randomUUID();
          await db.insert(subscriptions).values({
            id: subId,
            storeId: order.storeId,
            customerId: order.customerId,
            productId: order.productId,
            variantId: order.variantId,
            orderId: order.id,
            gatewayProvider: order.gatewayProvider,
            gatewayMode: order.gatewayMode,
            gatewaySubscriptionId: input.gatewaySubscriptionId,
            status: "active",
            currentPeriodStart: order.paidAt || backfillNow,
            currentPeriodEnd: periodEnd.toISOString(),
            cancelAtPeriodEnd: false,
            createdAt: backfillNow,
            updatedAt: backfillNow,
          });
          if (existingLicense && !existingLicense.subscriptionId) {
            await db
              .update(productLicenses)
              .set({ subscriptionId: subId, updatedAt: backfillNow })
              .where(eq(productLicenses.id, existingLicense.id));
          }
        }
      }
    }
    return { order, license: existingLicense ?? null, alreadyFulfilled: true };
  }

  // Never resurrect terminal post-paid or rejected orders via retried webhooks or verify calls
  if (
    order.status === "refunded" ||
    order.status === "partially_refunded" ||
    order.status === "rejected" ||
    order.status === "cancelled"
  ) {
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
      name: order.customerName.trim(),
      metadataJson: "{}",
      createdAt: now,
      updatedAt: now,
    });
    customer = await db.query.customers.findFirst({
      where: eq(customers.id, customerId),
    });
  }
  if (!customer) throw new Error("Failed to create customer record.");

  // Atomically claim order fulfillment so concurrent webhook + return redirect never race
  // and terminal statuses (refunded/rejected/cancelled) can never be resurrected.
  const claimedRows = await db
    .update(orders)
    .set({
      customerId: customer.id,
      status: "paid",
      gatewayPaymentId: input.gatewayPaymentId ?? order.gatewayPaymentId,
      paidAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(orders.id, order.id),
        inArray(orders.status, ["pending", "awaiting_verification", "failed"]),
      ),
    )
    .returning();

  if (claimedRows.length === 0) {
    // Another concurrent request already claimed this order — return existing state
    const existingLicense = await db.query.productLicenses.findFirst({
      where: eq(productLicenses.orderId, order.id),
    });
    return { order, license: existingLicense ?? null, alreadyFulfilled: true };
  }

  // Increment coupon usage atomically (unless already claimed on $0 checkout)
  if (order.couponId && !input.couponAlreadyClaimed) {
    await db
      .update(coupons)
      .set({
        usedCount: sql`${coupons.usedCount} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(coupons.id, order.couponId),
          or(isNull(coupons.maxUses), lt(coupons.usedCount, coupons.maxUses)),
        ),
      );
  }

  const product = await db.query.products.findFirst({
    where: eq(products.id, order.productId),
  });

  // Decrement physical stock atomically when a physical or multi-item cart order is paid
  let parsedCartItems: Array<{
    productId: string;
    name: string;
    quantity: number;
    deliveryType?: string;
  }> = [];
  if (order.customDataJson) {
    try {
      const meta = JSON.parse(order.customDataJson) as { cart_items?: string };
      if (meta.cart_items) {
        parsedCartItems = JSON.parse(meta.cart_items);
      }
    } catch {
      parsedCartItems = [];
    }
  }

  if (!input.stockAlreadyDeducted && parsedCartItems.length > 0) {
    for (const item of parsedCartItems) {
      if (item.deliveryType === "physical" && item.quantity > 0) {
        await db
          .update(products)
          .set({
            stockQuantity: sql`CASE WHEN ${products.stockQuantity} IS NULL THEN NULL ELSE MAX(0, ${products.stockQuantity} - ${Math.max(1, Math.floor(item.quantity))}) END`,
            updatedAt: now,
          })
          .where(
            and(
              eq(products.id, item.productId),
              eq(products.storeId, order.storeId),
            ),
          );
      }
    }
  } else if (
    !input.stockAlreadyDeducted &&
    product?.deliveryType === "physical" &&
    product.stockQuantity !== null &&
    product.stockQuantity !== undefined
  ) {
    const qty = Math.max(1, order.quantity ?? 1);
    await db
      .update(products)
      .set({
        stockQuantity: sql`MAX(0, ${products.stockQuantity} - ${qty})`,
        updatedAt: now,
      })
      .where(eq(products.id, product.id));
  }

  // Resolve optional Order Bump product (for stock deduction, license issuance & delivery)
  const orderBump = parseOrderBumpSnapshot(order.customDataJson);
  const bumpProduct = orderBump
    ? await db.query.products.findFirst({
        where: and(
          eq(products.id, orderBump.productId),
          eq(products.storeId, order.storeId),
        ),
      })
    : undefined;

  if (
    !input.stockAlreadyDeducted &&
    bumpProduct?.deliveryType === "physical" &&
    bumpProduct.stockQuantity !== null &&
    bumpProduct.stockQuantity !== undefined
  ) {
    await db
      .update(products)
      .set({
        stockQuantity: sql`MAX(0, ${products.stockQuantity} - 1)`,
        updatedAt: now,
      })
      .where(
        and(
          eq(products.id, bumpProduct.id),
          eq(products.storeId, order.storeId),
        ),
      );
  }
  const variant = order.variantId
    ? await db.query.productVariants.findFirst({
        where: eq(productVariants.id, order.variantId),
      })
    : null;

  // Create subscription if recurring (a variant with billingInterval === null is one-time / lifetime)
  let subscriptionId: string | null = null;
  let currentPeriodEnd: string | null = null;
  let licenseExpiresAt: string | null = null;
  const resolvedInterval = (
    variant ? variant.billingInterval : product?.billingInterval
  ) as "month" | "year" | null;
  const effectivePricingModel =
    product?.pricingModel === "subscription" && resolvedInterval !== null
      ? "subscription"
      : product?.pricingModel === "subscription"
        ? "one_time"
        : (product?.pricingModel ?? "one_time");

  if (effectivePricingModel === "subscription") {
    const interval = resolvedInterval ?? "month";
    const periodEnd = new Date();
    if (interval === "year") {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }
    currentPeriodEnd = periodEnd.toISOString();
    licenseExpiresAt = computeSubscriptionGraceExpiry(interval, null);

    if (input.gatewaySubscriptionId) {
      const existingSub = await db.query.subscriptions.findFirst({
        where: eq(subscriptions.gatewaySubscriptionId, input.gatewaySubscriptionId),
      });
      if (existingSub) {
        subscriptionId = existingSub.id;
      } else {
        subscriptionId = crypto.randomUUID();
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
          gatewaySubscriptionId: input.gatewaySubscriptionId,
          orderId: order.id,
          customerEmail: normalizedEmail,
          productId: order.productId,
          billingInterval: interval,
          currentPeriodEnd,
          expiresAt: licenseExpiresAt,
        });
      }
    }
  }

  // Generate or renew product license key if enabled
  let issuedLicense: typeof productLicenses.$inferSelect | null = null;
  let renewedExistingLicense = false;
  if (product?.licenseEnabled) {
    const baseLimit = variant?.seatLimit ?? product.baseSeatLimit ?? null;
    const seatLimit =
      baseLimit === null ? null : baseLimit + Math.max(0, order.extraSeats);

    let parsedOrderMeta: Record<string, unknown> = {};
    try {
      parsedOrderMeta = JSON.parse(order.customDataJson || "{}") as Record<
        string,
        unknown
      >;
    } catch {
      parsedOrderMeta = {};
    }
    const renewLicenseId =
      typeof parsedOrderMeta.renew_license_id === "string"
        ? parsedOrderMeta.renew_license_id.trim()
        : "";

    const existingToRenew = renewLicenseId
      ? await db.query.productLicenses.findFirst({
          where: and(
            eq(productLicenses.id, renewLicenseId),
            eq(productLicenses.storeId, order.storeId),
            eq(productLicenses.productId, order.productId),
          ),
        })
      : undefined;

    if (existingToRenew && existingToRenew.status !== "revoked") {
      // Extend the existing license in-place — keep the exact same key!
      const extendedExpiresAt =
        effectivePricingModel === "subscription"
          ? computeSubscriptionGraceExpiry(
              resolvedInterval ?? "month",
              existingToRenew.expiresAt,
            )
          : null;
      const nextSeatLimit = seatLimit ?? existingToRenew.seatLimit;

      await db
        .update(productLicenses)
        .set({
          status: "active",
          expiresAt: extendedExpiresAt,
          expiryReminderSentFor: null,
          seatLimit: nextSeatLimit,
          variantId: order.variantId ?? existingToRenew.variantId,
          subscriptionId: subscriptionId ?? existingToRenew.subscriptionId,
          updatedAt: now,
        })
        .where(eq(productLicenses.id, existingToRenew.id));

      licenseExpiresAt = extendedExpiresAt;
      renewedExistingLicense = true;
      issuedLicense =
        (await db.query.productLicenses.findFirst({
          where: eq(productLicenses.id, existingToRenew.id),
        })) ?? null;

      await dispatchStoreWebhooks(order.storeId, "license.updated", {
        licenseId: existingToRenew.id,
        licenseKey: existingToRenew.licenseKey,
        licenseKeyHash: existingToRenew.licenseKeyHash,
        orderId: order.id,
        orderNumber: order.orderNumber,
        productId: order.productId,
        externalProductId: product.externalProductId ?? null,
        licensePlan: product.licensePlan ?? null,
        status: "active",
        seatLimit: nextSeatLimit,
        expiresAt: extendedExpiresAt,
        renewed: true,
        customerEmail: normalizedEmail,
        customerName: customer.name,
      });
    } else {
      const licenseId = crypto.randomUUID();
      const prefix =
        (product.licensePrefix || "PAY")
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, 8) || "PAY";

      let licenseKey = generateLicenseKey(prefix, product.licensePlan);

      // Optional vendor autopilot: sign an Ed25519 PayFlan Pro token (`PAYLIC1...`)
      if (product.licenseFormat === "ed25519_pro") {
        const issuerPrivateKey = await getEnv("LICENSE_ISSUER_PRIVATE_KEY");
        if (issuerPrivateKey) {
          const proKeyId = generateLicenseKey("PROFLAN");
          licenseKey = await signPlatformLicense(
            {
              key: proKeyId,
              plan: "pro",
              email: normalizedEmail,
              features: [...PLATFORM_PRO_FEATURES],
              maxStores: seatLimit,
              issuedAt: now,
              expiresAt: licenseExpiresAt,
            },
            issuerPrivateKey,
          );
          await recordIssuedProLicense({
            licenseKey: proKeyId,
            holderEmail: normalizedEmail,
            holderName: order.customerName || "",
            note: `Venta automática (${order.orderNumber})`,
            source: "checkout",
            orderId: order.id,
            storeId: order.storeId,
            token: licenseKey,
            maxStores: seatLimit,
            features: [...PLATFORM_PRO_FEATURES],
            expiresAt: licenseExpiresAt,
            issuedAt: now,
          }).catch((err) =>
            console.error("[Fulfillment] Failed to record issued Pro ledger:", err),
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
        expiresAt: licenseExpiresAt,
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
        expiresAt: licenseExpiresAt,
        customerEmail: normalizedEmail,
        customerName: customer.name,
      });
    }
  }
  void renewedExistingLicense;

  // Issue separate license key if the Order Bump product also has licensing enabled
  let issuedBumpLicense: typeof productLicenses.$inferSelect | null = null;
  if (bumpProduct?.licenseEnabled) {
    const bumpLicenseId = crypto.randomUUID();
    const bumpPrefix =
      (bumpProduct.licensePrefix || "PAY")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8) || "PAY";
    let bumpKey = generateLicenseKey(bumpPrefix, bumpProduct.licensePlan);
    const bumpSeatLimit = bumpProduct.baseSeatLimit ?? null;

    if (bumpProduct.licenseFormat === "ed25519_pro") {
      const issuerPrivateKey = await getEnv("LICENSE_ISSUER_PRIVATE_KEY");
      if (issuerPrivateKey) {
        const proKeyId = generateLicenseKey("PROFLAN");
        bumpKey = await signPlatformLicense(
          {
            key: proKeyId,
            plan: "pro",
            email: normalizedEmail,
            features: [...PLATFORM_PRO_FEATURES],
            maxStores: bumpSeatLimit,
            issuedAt: now,
            expiresAt: null,
          },
          issuerPrivateKey,
        );
        await recordIssuedProLicense({
          licenseKey: proKeyId,
          holderEmail: normalizedEmail,
          holderName: order.customerName || "",
          note: `Order Bump (${order.orderNumber})`,
          source: "checkout",
          orderId: order.id,
          storeId: order.storeId,
          token: bumpKey,
          maxStores: bumpSeatLimit,
          features: [...PLATFORM_PRO_FEATURES],
          expiresAt: null,
          issuedAt: now,
        }).catch((err) =>
          console.error("[Fulfillment] Failed to record bump Pro ledger:", err),
        );
      }
    }

    const bumpKeyHash = await sha256Hex(bumpKey);
    await db.insert(productLicenses).values({
      id: bumpLicenseId,
      storeId: order.storeId,
      productId: bumpProduct.id,
      variantId: null,
      orderId: order.id,
      subscriptionId: null,
      customerId: customer.id,
      licenseKey: bumpKey,
      licenseKeyHash: bumpKeyHash,
      status: "active",
      seatLimit: bumpSeatLimit,
      expiresAt: null,
      createdAt: now,
      updatedAt: now,
    });

    issuedBumpLicense =
      (await db.query.productLicenses.findFirst({
        where: eq(productLicenses.id, bumpLicenseId),
      })) ?? null;

    await dispatchStoreWebhooks(order.storeId, "license.created", {
      licenseId: bumpLicenseId,
      licenseKey: bumpKey,
      licenseKeyHash: bumpKeyHash,
      licensePrefix: bumpPrefix,
      orderId: order.id,
      orderNumber: order.orderNumber,
      productId: bumpProduct.id,
      externalProductId: bumpProduct.externalProductId ?? null,
      licensePlan: bumpProduct.licensePlan ?? null,
      seatLimit: bumpSeatLimit,
      expiresAt: null,
      isOrderBump: true,
      customerEmail: normalizedEmail,
      customerName: customer.name,
    });
  }

  // Also issue licenses & collect delivery notes for additional digital items in a multi-item cart
  const extraCartDeliveryBlocks: string[] = [];
  if (parsedCartItems.length > 1) {
    const extraCartIds = Array.from(
      new Set(
        parsedCartItems
          .map((ci) => ci.productId)
          .filter((pid) => pid !== order.productId && pid !== bumpProduct?.id),
      ),
    );
    if (extraCartIds.length > 0) {
      const extraProds = await db.query.products.findMany({
        where: and(
          eq(products.storeId, order.storeId),
          inArray(products.id, extraCartIds),
        ),
      });
      for (const ep of extraProds) {
        if (ep.deliveryContent?.trim()) {
          extraCartDeliveryBlocks.push(
            `--- ${ep.name} ---\n${ep.deliveryContent.trim()}`,
          );
        }
        if (ep.licenseEnabled) {
          const epLicId = crypto.randomUUID();
          const epPrefix =
            (ep.licensePrefix || "PAY")
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, "")
              .slice(0, 8) || "PAY";
          const epKey = generateLicenseKey(epPrefix, ep.licensePlan);
          const epKeyHash = await sha256Hex(epKey);
          await db.insert(productLicenses).values({
            id: epLicId,
            storeId: order.storeId,
            productId: ep.id,
            variantId: null,
            orderId: order.id,
            subscriptionId: null,
            customerId: customer.id,
            licenseKey: epKey,
            licenseKeyHash: epKeyHash,
            status: "active",
            seatLimit: ep.baseSeatLimit ?? null,
            expiresAt: null,
            createdAt: now,
            updatedAt: now,
          });
          extraCartDeliveryBlocks.push(`Licencia (${ep.name}): ${epKey}`);
        }
      }
    }
  }

  const combinedDeliveryContent = [
    product?.deliveryContent?.trim() || "",
    bumpProduct?.deliveryContent?.trim()
      ? `--- ${bumpProduct.name} ---\n${bumpProduct.deliveryContent.trim()}`
      : "",
    issuedBumpLicense
      ? `Licencia adicional (${bumpProduct?.name ?? "Order Bump"}): ${issuedBumpLicense.licenseKey}`
      : "",
    ...extraCartDeliveryBlocks,
  ]
    .filter(Boolean)
    .join("\n\n") || null;

  const displayProductName = [
    variant
      ? `${product?.name || "Producto"} — ${variant.name}`
      : product?.name || "Producto",
    bumpProduct ? `+ ${bumpProduct.name}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const updatedOrder = await db.query.orders.findFirst({
    where: eq(orders.id, order.id),
  });
  const store = await db.query.stores.findFirst({
    where: eq(stores.id, order.storeId),
  });
  const [canWhiteLabel, canCustomEmail] = await Promise.all([
    hasPlatformProFeature("white_label").catch(() => false),
    hasPlatformProFeature("email_templates").catch(() => false),
  ]);

  const renewedExpiryFormatted =
    renewedExistingLicense && issuedLicense?.expiresAt
      ? new Date(issuedLicense.expiresAt).toLocaleDateString("es-GT", {
          year: "numeric",
          month: "long",
          day: "numeric",
          timeZone: "UTC",
        })
      : renewedExistingLicense
        ? "Vitalicia"
        : null;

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
      pricingModel: effectivePricingModel,
      billingInterval: resolvedInterval,
      currentPeriodEnd,
      expiresAt: licenseExpiresAt,
      subscriptionId,
      licenseKey: issuedLicense?.licenseKey ?? null,
      licenseKeyHash: issuedLicense?.licenseKeyHash ?? null,
      orderBump: orderBump
        ? {
            productId: orderBump.productId,
            name: orderBump.name,
            priceCents: orderBump.priceCents,
            licenseKey: issuedBumpLicense?.licenseKey ?? null,
          }
        : null,
      renewed: renewedExistingLicense,
    }),
    sendOrderReceiptEmail({
      toEmail: normalizedEmail,
      customerName: customer.name,
      storeName: store?.name || "PayFlan Store",
      supportEmail: store?.supportEmail,
      orderId: order.id,
      orderNumber: order.orderNumber,
      productName: displayProductName,
      totalCents: order.totalCents,
      currency: order.currency,
      licenseKey: issuedLicense?.licenseKey ?? issuedBumpLicense?.licenseKey ?? null,
      deliveryContent: combinedDeliveryContent,
      isRenewal: renewedExistingLicense,
      expiresAtFormatted: renewedExpiryFormatted,
      whiteLabel: Boolean(canWhiteLabel && store?.whiteLabelEnabled),
      emailCustomization: canCustomEmail
        ? parseEmailCustomization(store?.emailCustomizationJson)
        : undefined,
    }),
    sendStoreTelegramAlert(order.storeId, {
      emoji: renewedExistingLicense ? "🔄" : "💰",
      title: renewedExistingLicense
        ? "Renovación de licencia confirmada"
        : "Nueva venta confirmada",
      storeName: store?.name || "PayFlan",
      lines: [
        {
          label: "Producto",
          value: displayProductName,
        },
        ...(orderBump
          ? [
              {
                label: "⚡ Order Bump",
                value: `${orderBump.name} (+${formatMoney(orderBump.priceCents, order.currency)})`,
              },
            ]
          : []),
        { label: "Total", value: formatMoney(order.totalCents, order.currency) },
        { label: "Pasarela", value: order.gatewayProvider },
        { label: "Cliente", value: normalizedEmail },
        { label: "Orden", value: order.orderNumber },
        ...(() => {
          if (!order.shippingAddressJson) return [];
          try {
            const addr = JSON.parse(order.shippingAddressJson) as {
              fullName?: string;
              phone?: string;
              addressLine1?: string;
              city?: string;
              notes?: string;
            };
            return [
              { label: "Cantidad", value: String(order.quantity ?? 1) },
              {
                label: "Envío a",
                value: [addr.fullName, addr.addressLine1, addr.city]
                  .filter(Boolean)
                  .join(" · "),
              },
              ...(addr.phone ? [{ label: "WhatsApp/Tel", value: addr.phone }] : []),
            ];
          } catch {
            return [];
          }
        })(),
        ...(issuedLicense
          ? [
              { label: "Licencia", value: issuedLicense.licenseKey },
              ...(renewedExpiryFormatted
                ? [{ label: "Nueva vigencia", value: renewedExpiryFormatted }]
                : []),
              {
                label: "Asientos",
                value:
                  issuedLicense.seatLimit === null
                    ? "Ilimitados"
                    : String(issuedLicense.seatLimit),
              },
            ]
          : []),
      ],
    }),
  ]);

  return {
    order: updatedOrder ?? order,
    license: issuedLicense,
    alreadyFulfilled: false,
  };
}

/**
 * Extends an active/expired subscription and its linked license upon recurring renewal payment.
 * Adds the 3-day billing grace period (33d monthly / 368d yearly) and notifies store webhooks.
 */
export async function renewSubscription(input: {
  storeId: string;
  gatewaySubscriptionId: string;
  gatewayPaymentId?: string;
}) {
  const db = await getDb();
  const sub = await db.query.subscriptions.findFirst({
    where: and(
      eq(subscriptions.storeId, input.storeId),
      eq(subscriptions.gatewaySubscriptionId, input.gatewaySubscriptionId),
    ),
  });
  if (!sub) return { renewed: false as const };

  const [product, variant, customer, lic] = await Promise.all([
    db.query.products.findFirst({ where: eq(products.id, sub.productId) }),
    sub.variantId
      ? db.query.productVariants.findFirst({
          where: eq(productVariants.id, sub.variantId),
        })
      : Promise.resolve(null),
    db.query.customers.findFirst({ where: eq(customers.id, sub.customerId) }),
    db.query.productLicenses.findFirst({
      where: eq(productLicenses.subscriptionId, sub.id),
    }),
  ]);

  const interval: "month" | "year" =
    (variant ? variant.billingInterval : product?.billingInterval) === "year"
      ? "year"
      : "month";

  const now = new Date().toISOString();
  const basePeriodEndMs = sub.currentPeriodEnd
    ? Date.parse(sub.currentPeriodEnd)
    : NaN;
  const periodAnchor = new Date(
    Number.isFinite(basePeriodEndMs) && basePeriodEndMs > Date.now()
      ? basePeriodEndMs
      : Date.now(),
  );
  if (interval === "year") {
    periodAnchor.setFullYear(periodAnchor.getFullYear() + 1);
  } else {
    periodAnchor.setMonth(periodAnchor.getMonth() + 1);
  }
  const nextPeriodEnd = periodAnchor.toISOString();
  const nextExpiresAt = computeSubscriptionGraceExpiry(
    interval,
    lic?.expiresAt ?? sub.currentPeriodEnd,
  );

  await db
    .update(subscriptions)
    .set({
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd: nextPeriodEnd,
      updatedAt: now,
    })
    .where(eq(subscriptions.id, sub.id));

  if (lic) {
    await db
      .update(productLicenses)
      .set({
        status: "active",
        expiresAt: nextExpiresAt,
        updatedAt: now,
      })
      .where(eq(productLicenses.id, lic.id));
  }

  await Promise.allSettled([
    dispatchStoreWebhooks(sub.storeId, "subscription.renewed", {
      subscriptionId: sub.id,
      gatewaySubscriptionId: sub.gatewaySubscriptionId,
      gatewayPaymentId: input.gatewayPaymentId ?? null,
      orderId: sub.orderId,
      productId: sub.productId,
      externalProductId: product?.externalProductId ?? null,
      licensePlan: product?.licensePlan ?? null,
      licenseKey: lic?.licenseKey ?? null,
      billingInterval: interval,
      currentPeriodEnd: nextPeriodEnd,
      expiresAt: nextExpiresAt,
      customerEmail: customer?.email ?? null,
    }),
    sendStoreTelegramAlert(sub.storeId, {
      emoji: "🔄",
      title: "Suscripción renovada",
      lines: [
        { label: "Producto", value: product?.name || sub.productId },
        { label: "Cliente", value: customer?.email || "N/A" },
        { label: "Licencia", value: lic?.licenseKey || "N/A" },
        { label: "Nueva vigencia", value: nextExpiresAt.slice(0, 10) },
      ],
    }),
  ]);

  return {
    renewed: true as const,
    subscriptionId: sub.id,
    expiresAt: nextExpiresAt,
  };
}
