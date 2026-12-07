import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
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

    const refundAmount = body.amountCents ?? order.totalCents - order.refundedCents;
    if (refundAmount <= 0) {
      return NextResponse.json(
        { error: "Order is already fully refunded." },
        { status: 400 },
      );
    }

    if (
      order.gatewayProvider !== "free" &&
      order.gatewayProvider !== "manual_bank_gt" &&
      order.gatewayPaymentId
    ) {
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
    }

    const nextRefunded = Math.min(order.totalCents, order.refundedCents + refundAmount);
    const nextStatus =
      nextRefunded >= order.totalCents ? "refunded" : "partially_refunded";

    await db
      .update(orders)
      .set({
        refundedCents: nextRefunded,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(orders.id, order.id));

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
