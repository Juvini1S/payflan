import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { fulfillPaidOrder } from "@/lib/fulfillment.service";

/**
 * 1-click merchant approval for manual bank transfers / QR deposits (Guatemala/LatAm).
 */
export async function POST(
  _request: Request,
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
      order.status === "refunded" ||
      order.status === "partially_refunded" ||
      order.status === "rejected" ||
      order.status === "cancelled"
    ) {
      return NextResponse.json(
        { error: "Cannot approve an order that was already refunded or rejected." },
        { status: 409 },
      );
    }

    const result = await fulfillPaidOrder({
      orderId: order.id,
      gatewayPaymentId: order.proofReference || `manual-${order.orderNumber}`,
    });

    return NextResponse.json({
      ok: true,
      order: result.order,
      licenseKey: result.license?.licenseKey ?? null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not approve order.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
