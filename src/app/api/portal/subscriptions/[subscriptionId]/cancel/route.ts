import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { customers, orders, subscriptions } from "@/db/schema";
import type { GatewayMode, GatewayProviderId } from "@/gateways/types";
import { getCustomerSession } from "@/lib/auth";
import { loadStoreGatewayRuntime } from "@/lib/gateways.service";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

const cancelSchema = z
  .object({
    email: z.string().email().optional(),
    orderNumber: z.string().min(3).optional(),
  })
  .optional();

export async function POST(
  request: Request,
  context: { params: Promise<{ subscriptionId: string }> },
) {
  try {
    const { subscriptionId } = await context.params;
    const rawBody = await request.json().catch(() => ({}));
    const body = cancelSchema.parse(rawBody);
    const db = await getDb();

    const sub = await db.query.subscriptions.findFirst({
      where: eq(subscriptions.id, subscriptionId),
    });
    if (!sub) {
      return NextResponse.json(
        { error: "Subscription not found." },
        { status: 404 },
      );
    }

    // 1. Check authenticated HttpOnly customer portal session first
    const session = await getCustomerSession();
    let authorizedEmail: string | null = null;

    if (
      session &&
      session.customerId === sub.customerId &&
      session.storeId === sub.storeId
    ) {
      authorizedEmail = session.email;
    } else if (body?.email && body?.orderNumber) {
      // 2. Fallback: verify customer ownership using email + verified paid order in the same store
      const normalizedEmail = body.email.trim().toLowerCase();
      const customer = await db.query.customers.findFirst({
        where: and(
          eq(customers.id, sub.customerId),
          eq(customers.email, normalizedEmail),
        ),
      });
      const order = await db.query.orders.findFirst({
        where: and(
          eq(orders.orderNumber, body.orderNumber.trim().toUpperCase()),
          eq(orders.customerEmail, normalizedEmail),
          eq(orders.storeId, sub.storeId),
          eq(orders.status, "paid"),
        ),
      });
      if (customer && order) {
        authorizedEmail = normalizedEmail;
      }
    }

    if (!authorizedEmail) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
    const normalizedEmail = authorizedEmail;

    if (sub.status === "cancelled") {
      return NextResponse.json({ ok: true, status: "cancelled" });
    }

    // Cancel upstream at Stripe / PayPal if supported
    if (sub.gatewaySubscriptionId) {
      try {
        const { adapter, context: gwCtx } = await loadStoreGatewayRuntime(
          sub.storeId,
          sub.gatewayProvider as GatewayProviderId,
          sub.gatewayMode as GatewayMode,
        );
        if (adapter.cancelSubscription) {
          await adapter.cancelSubscription(
            { gatewaySubscriptionId: sub.gatewaySubscriptionId },
            gwCtx,
          );
        }
      } catch (err) {
        console.error("[Portal Cancel Subscription] Upstream cancel error:", err);
      }
    }

    const now = new Date().toISOString();
    await db
      .update(subscriptions)
      .set({
        status: "cancelled",
        cancelledAt: now,
        cancelledBy: "customer_portal",
        updatedAt: now,
      })
      .where(eq(subscriptions.id, sub.id));

    await dispatchStoreWebhooks(sub.storeId, "subscription.cancelled", {
      subscriptionId: sub.id,
      gatewaySubscriptionId: sub.gatewaySubscriptionId,
      customerEmail: normalizedEmail,
      currentPeriodEnd: sub.currentPeriodEnd,
      cancelledBy: "customer_portal",
    });

    return NextResponse.json({ ok: true, status: "cancelled" });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not cancel subscription.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
