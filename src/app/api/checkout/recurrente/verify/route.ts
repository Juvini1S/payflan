import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import { verifyRecurrenteCheckout } from "@/gateways/recurrente";
import type { GatewayMode } from "@/gateways/types";
import { fulfillPaidOrder } from "@/lib/fulfillment.service";
import { loadStoreGatewayRuntime } from "@/lib/gateways.service";

const verifySchema = z.object({
  orderId: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const body = verifySchema.parse(await request.json());
    const db = await getDb();
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, body.orderId),
    });
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }
    if (order.gatewayProvider !== "recurrente") {
      return NextResponse.json(
        { error: "Order is not a Recurrente checkout." },
        { status: 400 },
      );
    }

    if (order.status === "paid") {
      return NextResponse.json({
        paid: true,
        orderId: order.id,
        successUrl: `/order/${order.id}`,
      });
    }
    if (
      order.status === "refunded" ||
      order.status === "partially_refunded" ||
      order.status === "rejected" ||
      order.status === "cancelled"
    ) {
      return NextResponse.json(
        { error: "This order is already closed and cannot be verified." },
        { status: 409 },
      );
    }

    if (!order.gatewaySessionId) {
      return NextResponse.json(
        { error: "Order has no Recurrente checkout session." },
        { status: 400 },
      );
    }

    const { context } = await loadStoreGatewayRuntime(
      order.storeId,
      "recurrente",
      order.gatewayMode as GatewayMode,
    );

    const verification = await verifyRecurrenteCheckout(
      order.gatewaySessionId,
      context,
    );

    if (verification.paid) {
      const fulfilled = await fulfillPaidOrder({
        orderId: order.id,
        gatewayPaymentId: verification.paymentId,
      });
      return NextResponse.json({
        paid: true,
        orderId: order.id,
        licenseKey: fulfilled.license?.licenseKey ?? null,
        successUrl: `/order/${order.id}`,
      });
    }

    return NextResponse.json({
      paid: false,
      status: verification.status,
      orderId: order.id,
      successUrl: `/order/${order.id}`,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not verify payment.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
