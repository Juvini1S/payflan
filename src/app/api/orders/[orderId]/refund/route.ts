import { NextResponse } from "next/server";
import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, productLicenses, stores } from "@/db/schema";
import type { GatewayMode, GatewayProviderId } from "@/gateways/types";
import { requireSession } from "@/lib/auth";
import { loadStoreGatewayRuntime } from "@/lib/gateways.service";
import { formatMoney } from "@/lib/pricing";
import { sendStoreTelegramAlert } from "@/lib/telegram.service";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

const refundSchema = z.object({
  amountCents: z.number().int().min(1).optional(),
  reason: z.string().max(200).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { orderId } = await context.params;
    const body = refundSchema.parse(await request.json().catch(() => ({})));
    const db = await getDb();
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, orderId),
    });
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, order.storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (order.status !== "paid" && order.status !== "partially_refunded") {
      return NextResponse.json(
        { error: "Only paid or partially refunded orders can be refunded." },
        { status: 400 },
      );
    }

    const remainingCents = order.totalCents - order.refundedCents;
    if (remainingCents <= 0) {
      return NextResponse.json(
        { error: "Order is already fully refunded." },
        { status: 400 },
      );
    }

    const refundAmount = body.amountCents ?? remainingCents;
    if (refundAmount <= 0 || refundAmount > remainingCents) {
      return NextResponse.json(
        { error: "Refund amount exceeds remaining refundable balance." },
        { status: 400 },
      );
    }

    // Atomically reserve the refund amount BEFORE calling the upstream payment gateway
    // to prevent double-refund race conditions on rapid clicks or replayed requests.
    const prevRefundedCents = order.refundedCents;
    const prevStatus = order.status;
    const now = new Date().toISOString();
    const claimed = await db
      .update(orders)
      .set({
        refundedCents: sql`${orders.refundedCents} + ${refundAmount}`,
        status: sql`CASE WHEN ${orders.refundedCents} + ${refundAmount} >= ${orders.totalCents} THEN 'refunded' ELSE 'partially_refunded' END`,
        updatedAt: now,
      })
      .where(
        and(
          eq(orders.id, order.id),
          inArray(orders.status, ["paid", "partially_refunded"]),
          lte(sql`${orders.refundedCents} + ${refundAmount}`, orders.totalCents),
        ),
      )
      .returning();

    if (claimed.length === 0) {
      return NextResponse.json(
        { error: "Refund already in progress or order already fully refunded." },
        { status: 409 },
      );
    }

    const updatedOrder = claimed[0];
    const nextRefunded = updatedOrder.refundedCents;
    const nextStatus = updatedOrder.status;

    if (
      order.gatewayProvider !== "free" &&
      order.gatewayProvider !== "manual_bank_gt" &&
      order.gatewayPaymentId
    ) {
      try {
        const { adapter, context: gwCtx } = await loadStoreGatewayRuntime(
          order.storeId,
          order.gatewayProvider as GatewayProviderId,
          order.gatewayMode as GatewayMode,
        );
        if (adapter.refundPayment) {
          await adapter.refundPayment(
            {
              gatewayPaymentId: order.gatewayPaymentId,
              amountCents: refundAmount,
              currency: order.currency,
              reason: body.reason,
            },
            gwCtx,
          );
        }
      } catch (gatewayErr) {
        // Roll back reserved refund balance if upstream gateway rejected the refund
        await db
          .update(orders)
          .set({
            refundedCents: prevRefundedCents,
            status: prevStatus,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(orders.id, order.id));
        throw gatewayErr;
      }
    }

    const issuedLicense = await db.query.productLicenses.findFirst({
      where: eq(productLicenses.orderId, order.id),
    });
    if (issuedLicense && nextStatus === "refunded") {
      await db
        .update(productLicenses)
        .set({ status: "revoked", updatedAt: new Date().toISOString() })
        .where(eq(productLicenses.id, issuedLicense.id));
    }

    await Promise.allSettled([
      dispatchStoreWebhooks(order.storeId, "order.refunded", {
        orderId: order.id,
        orderNumber: order.orderNumber,
        refundedCents: refundAmount,
        status: nextStatus,
        licenseKey: issuedLicense?.licenseKey ?? null,
        licenseKeyHash: issuedLicense?.licenseKeyHash ?? null,
      }),
      sendStoreTelegramAlert(order.storeId, {
        emoji: "🔴",
        title: "Orden reembolsada",
        storeName: store.name,
        lines: [
          { label: "Orden", value: order.orderNumber },
          { label: "Cliente", value: order.customerEmail },
          { label: "Monto devuelto", value: formatMoney(refundAmount, order.currency) },
          { label: "Estado", value: nextStatus },
          ...(issuedLicense
            ? [{ label: "Licencia", value: `${issuedLicense.licenseKey} (revocada)` }]
            : []),
        ],
      }),
    ]);

    return NextResponse.json({
      ok: true,
      status: nextStatus,
      refundedCents: nextRefunded,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Refund failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
