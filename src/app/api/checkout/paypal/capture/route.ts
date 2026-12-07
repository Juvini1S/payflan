import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import type { GatewayMode } from "@/gateways/types";
import { fulfillPaidOrder } from "@/lib/fulfillment.service";
import { loadStoreGatewayRuntime } from "@/lib/gateways.service";

const captureSchema = z.object({
  orderId: z.string().min(1),
  paypalOrderId: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const body = captureSchema.parse(await request.json());
    const db = await getDb();
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, body.orderId),
    });
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }
    if (order.status === "paid") {
      return NextResponse.json({
        paid: true,
        orderId: order.id,
        successUrl: `/order/${order.id}`,
      });
    }

    const { adapter, context } = await loadStoreGatewayRuntime(
      order.storeId,
      "paypal",
      order.gatewayMode as GatewayMode,
    );
    if (!adapter.capturePayment) {
      return NextResponse.json(
        { error: "PayPal capture is unavailable." },
        { status: 400 },
      );
    }

    const captured = await adapter.capturePayment(
      { gatewaySessionId: body.paypalOrderId, orderId: order.id },
      context,
    );
    if (!captured.paid) {
      return NextResponse.json(
        { error: "PayPal payment was not completed." },
        { status: 402 },
      );
    }

    const fulfilled = await fulfillPaidOrder({
      orderId: order.id,
      gatewayPaymentId: captured.gatewayPaymentId,
    });

    return NextResponse.json({
      paid: true,
      orderId: order.id,
      licenseKey: fulfilled.license?.licenseKey ?? null,
      successUrl: `/order/${order.id}`,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not capture PayPal order.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
