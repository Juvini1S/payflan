import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, productLicenses, stores, subscriptions } from "@/db/schema";
import type { GatewayProviderId } from "@/gateways/types";
import { fulfillPaidOrder, renewSubscription } from "@/lib/fulfillment.service";
import { loadStoreGatewayRuntime } from "@/lib/gateways.service";
import { getClientIp } from "@/lib/security";
import { recordSecurityEvent } from "@/lib/security-events.service";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string; storeId: string }> },
) {
  try {
    const { provider, storeId } = await context.params;
    const rawBody = await request.text();

    const { adapter, context: gwCtx } = await loadStoreGatewayRuntime(
      storeId,
      provider as GatewayProviderId,
    );

    if (!adapter.verifyAndParseWebhook) {
      return NextResponse.json(
        { error: `Provider ${provider} does not support webhooks.` },
        { status: 400 },
      );
    }

    const event = await adapter.verifyAndParseWebhook(
      rawBody,
      request.headers,
      gwCtx,
    );

    const db = await getDb();

    if (event.type === "payment.succeeded") {
      let targetOrderId = event.orderId;
      if (!targetOrderId && event.gatewaySessionId) {
        const orderBySession = await db.query.orders.findFirst({
          where: and(
            eq(orders.storeId, storeId),
            eq(orders.gatewaySessionId, event.gatewaySessionId),
          ),
        });
        targetOrderId = orderBySession?.id;
      }

      if (targetOrderId) {
        const scopedOrder = await db.query.orders.findFirst({
          where: and(
            eq(orders.id, targetOrderId),
            eq(orders.storeId, storeId),
          ),
        });
        if (!scopedOrder) {
          // If the same merchant shares one gateway account (e.g. Whop/Stripe)
          // across multiple stores, Whop broadcasts webhooks to every endpoint
          // registered on that account. Ignore sibling-store events cleanly (200)
          // instead of triggering false CRITICAL alerts and 404 retry storms.
          const [anyOrder, currentStore] = await Promise.all([
            db.query.orders.findFirst({ where: eq(orders.id, targetOrderId) }),
            db.query.stores.findFirst({ where: eq(stores.id, storeId) }),
          ]);
          if (anyOrder && currentStore) {
            const orderStore = await db.query.stores.findFirst({
              where: eq(stores.id, anyOrder.storeId),
            });
            if (orderStore && orderStore.ownerId === currentStore.ownerId) {
              return NextResponse.json({
                received: true,
                ignored: "sibling_store_same_owner",
              });
            }
          }

          void recordSecurityEvent({
            event: "payment_mismatch",
            ip: getClientIp(request),
            path: `/api/webhooks/gateway/${provider}/${storeId}`,
            detail: "Webhook attempted to fulfill an order outside this store",
            meta: { targetOrderId, storeId },
          });
          return NextResponse.json(
            { error: "Order does not belong to this store." },
            { status: 404 },
          );
        }
        const fulfilled = await fulfillPaidOrder({
          orderId: scopedOrder.id,
          gatewayPaymentId: event.gatewayPaymentId,
          gatewaySubscriptionId: event.gatewaySubscriptionId,
        });
        // If initial order was already paid and this is a recurring charge, renew subscription!
        if (fulfilled.alreadyFulfilled && event.gatewaySubscriptionId) {
          await renewSubscription({
            storeId,
            gatewaySubscriptionId: event.gatewaySubscriptionId,
            gatewayPaymentId: event.gatewayPaymentId,
          });
        }
      } else if (event.gatewaySubscriptionId) {
        await renewSubscription({
          storeId,
          gatewaySubscriptionId: event.gatewaySubscriptionId,
          gatewayPaymentId: event.gatewayPaymentId,
        });
      }
    } else if (event.type === "payment.failed" && event.orderId) {
      // Only transition still-pending orders so an out-of-order failure event
      // never overwrites an already paid or refunded order.
      await db
        .update(orders)
        .set({ status: "failed", updatedAt: new Date().toISOString() })
        .where(
          and(
            eq(orders.id, event.orderId),
            eq(orders.storeId, storeId),
            inArray(orders.status, ["pending", "awaiting_verification"]),
          ),
        );
    } else if (event.type === "payment.refunded" && event.gatewayPaymentId) {
      const order = await db.query.orders.findFirst({
        where: and(
          eq(orders.storeId, storeId),
          eq(orders.gatewayPaymentId, event.gatewayPaymentId),
        ),
      });
      if (order) {
        const refundedCents = Math.min(
          order.totalCents,
          Math.max(order.refundedCents, event.amountCents ?? order.totalCents),
        );
        const status =
          refundedCents >= order.totalCents ? "refunded" : "partially_refunded";
        const now = new Date().toISOString();
        await db
          .update(orders)
          .set({
            status,
            refundedCents,
            updatedAt: now,
          })
          .where(eq(orders.id, order.id));
        if (status === "refunded") {
          await db
            .update(productLicenses)
            .set({ status: "revoked", updatedAt: now })
            .where(eq(productLicenses.orderId, order.id));
        }
        await dispatchStoreWebhooks(storeId, "order.refunded", {
          orderId: order.id,
          refundedCents,
          status,
        });
      }
    } else if (
      event.type === "subscription.cancelled" &&
      event.gatewaySubscriptionId
    ) {
      const sub = await db.query.subscriptions.findFirst({
        where: and(
          eq(subscriptions.storeId, storeId),
          eq(subscriptions.gatewaySubscriptionId, event.gatewaySubscriptionId),
        ),
      });
      if (sub) {
        const now = new Date().toISOString();
        await db
          .update(subscriptions)
          .set({
            status: "cancelled",
            cancelledAt: now,
            cancelledBy: "gateway_webhook",
            updatedAt: now,
          })
          .where(eq(subscriptions.id, sub.id));
        await dispatchStoreWebhooks(storeId, "subscription.cancelled", {
          subscriptionId: sub.id,
          gatewaySubscriptionId: sub.gatewaySubscriptionId,
          currentPeriodEnd: sub.currentPeriodEnd,
        });
      }
    }

    return NextResponse.json({ received: true, eventType: event.type });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook error.";
    void recordSecurityEvent({
      event: "webhook_sig_failed",
      ip: getClientIp(request),
      path: "/api/webhooks/gateway",
      detail: message,
    });
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
