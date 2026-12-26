import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import type { GatewayMode } from "@/gateways/types";
import { fulfillPaidOrder } from "@/lib/fulfillment.service";
import { loadStoreGatewayRuntime } from "@/lib/gateways.service";
import { getClientIp } from "@/lib/security";
import { recordSecurityEvent } from "@/lib/security-events.service";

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
    if (order.gatewayProvider !== "paypal") {
      void recordSecurityEvent({
        event: "payment_mismatch",
        ip: getClientIp(request),
        path: "/api/checkout/paypal/capture",
        detail: "Non-PayPal order submitted to PayPal capture endpoint",
        meta: { orderId: order.id, provider: order.gatewayProvider },
      });
      return NextResponse.json(
        { error: "Order is not a PayPal checkout." },
        { status: 400 },
      );
    }
    if (!order.gatewaySessionId || order.gatewaySessionId !== body.paypalOrderId) {
      void recordSecurityEvent({
        event: "payment_mismatch",
        ip: getClientIp(request),
        path: "/api/checkout/paypal/capture",
        detail: "PayPal order ID does not match order gatewaySessionId",
        meta: { orderId: order.id },
      });
      return NextResponse.json(
        { error: "PayPal order token does not match this order." },
        { status: 403 },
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
        { error: "This order is already closed and cannot be captured." },
        { status: 409 },
      );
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
