import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { formatMoney } from "@/lib/pricing";
import { sendStoreTelegramAlert } from "@/lib/telegram.service";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

/**
 * Merchant action to reject an invalid manual bank transfer while preserving
 * the uploaded proof file and reference for audit records.
 */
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

    if (
      order.status !== "awaiting_verification" &&
      order.status !== "pending"
    ) {
      return NextResponse.json(
        {
          error:
            "Solo se pueden rechazar órdenes pendientes o en verificación.",
        },
        { status: 400 },
      );
    }

    let reason = "";
    try {
      const body = (await request.json()) as { reason?: string };
      reason = String(body.reason || "").trim().slice(0, 300);
    } catch {
      // Optional JSON body
    }

    let customData: Record<string, unknown> = {};
    try {
      customData = JSON.parse(order.customDataJson || "{}");
    } catch {
      customData = {};
    }
    if (reason) {
      customData.rejectionReason = reason;
    }
    customData.rejectedAt = new Date().toISOString();

    const now = new Date().toISOString();
    await db
      .update(orders)
      .set({
        status: "rejected",
        customDataJson: JSON.stringify(customData),
        updatedAt: now,
      })
      .where(eq(orders.id, order.id));

    await Promise.allSettled([
      dispatchStoreWebhooks(order.storeId, "order.rejected", {
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerEmail: order.customerEmail,
        reason: reason || null,
      }),
      sendStoreTelegramAlert(order.storeId, {
        emoji: "❌",
        title: "Transferencia rechazada",
        storeName: store.name,
        lines: [
          { label: "Orden", value: order.orderNumber },
          { label: "Cliente", value: order.customerEmail },
          { label: "Monto", value: formatMoney(order.totalCents, order.currency) },
          ...(reason ? [{ label: "Motivo", value: reason }] : []),
        ],
      }),
    ]);

    return NextResponse.json({
      ok: true,
      status: "rejected",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not reject order.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
