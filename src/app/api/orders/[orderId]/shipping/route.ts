import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, products, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { sendOrderShippedEmail } from "@/lib/email.service";

const updateShippingSchema = z.object({
  shippingStatus: z.enum(["pending", "shipped", "delivered"]),
  trackingCarrier: z.string().trim().max(80).nullable().optional(),
  trackingNumber: z.string().trim().max(120).nullable().optional(),
  notifyBuyer: z.boolean().default(true),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { orderId } = await context.params;
    const body = updateShippingSchema.parse(await request.json());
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
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const prevStatus = order.shippingStatus;
    const carrier = body.trackingCarrier?.trim() || null;
    const tracking = body.trackingNumber?.trim() || null;

    await db
      .update(orders)
      .set({
        shippingStatus: body.shippingStatus,
        trackingCarrier: carrier,
        trackingNumber: tracking,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(orders.id, order.id));

    let emailSent = false;
    if (
      body.notifyBuyer &&
      body.shippingStatus === "shipped" &&
      prevStatus !== "shipped"
    ) {
      const product = await db.query.products.findFirst({
        where: eq(products.id, order.productId),
      });
      try {
        await sendOrderShippedEmail({
          toEmail: order.customerEmail,
          customerName: order.customerName,
          storeName: store.name,
          supportEmail: store.supportEmail,
          accentColor: store.primaryColor,
          orderId: order.id,
          orderNumber: order.orderNumber,
          productName: product?.name || "Tu pedido",
          quantity: order.quantity ?? 1,
          trackingCarrier: carrier,
          trackingNumber: tracking,
        });
        emailSent = true;
      } catch (err) {
        console.error("[Shipping] Failed to send shipped email:", err);
      }
    }

    return NextResponse.json({
      ok: true,
      shippingStatus: body.shippingStatus,
      trackingCarrier: carrier,
      trackingNumber: tracking,
      emailSent,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo actualizar el envío.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
