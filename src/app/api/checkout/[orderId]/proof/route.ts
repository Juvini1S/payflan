import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import { formatMoney } from "@/lib/pricing";
import { getStorage } from "@/lib/storage";
import { sendStoreTelegramAlert } from "@/lib/telegram.service";
import { dispatchStoreWebhooks } from "@/lib/webhooks.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const { orderId } = await context.params;
    const db = await getDb();
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, orderId),
    });
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }
    if (order.status === "paid") {
      return NextResponse.json({ error: "Order is already paid." }, { status: 400 });
    }

    const contentType = request.headers.get("content-type") || "";
    let reference = "";
    let proofFileKey: string | null = order.proofFileKey;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      reference = String(formData.get("reference") || "").trim();
      const file = formData.get("proof");
      if (file instanceof File && file.size > 0) {
        if (file.size > 10 * 1024 * 1024) {
          return NextResponse.json(
            { error: "Proof file must be 10 MB or smaller." },
            { status: 400 },
          );
        }
        const storage = await getStorage();
        const ext = file.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "") || "bin";
        proofFileKey = `proofs/${order.storeId}/${order.id}.${ext}`;
        await storage.put(proofFileKey, await file.arrayBuffer(), {
          contentType: file.type || "application/octet-stream",
        });
      }
    } else {
      const json = (await request.json()) as { reference?: string };
      reference = String(json.reference || "").trim();
    }

    if (!reference && !proofFileKey) {
      return NextResponse.json(
        { error: "Provide a bank reference number or upload a receipt image." },
        { status: 400 },
      );
    }

    await db
      .update(orders)
      .set({
        status: "awaiting_verification",
        proofReference: reference || order.proofReference,
        proofFileKey,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(orders.id, order.id));

    await Promise.allSettled([
      dispatchStoreWebhooks(order.storeId, "order.awaiting_verification", {
        orderId: order.id,
        orderNumber: order.orderNumber,
        reference,
        hasProofFile: Boolean(proofFileKey),
      }),
      sendStoreTelegramAlert(order.storeId, {
        emoji: "🏦",
        title: "Transferencia pendiente de aprobación",
        lines: [
          { label: "Orden", value: order.orderNumber },
          { label: "Cliente", value: order.customerEmail },
          { label: "Monto", value: formatMoney(order.totalCents, order.currency) },
          { label: "Boleta / Ref", value: reference || "Archivo adjunto" },
        ],
      }),
    ]);

    return NextResponse.json({
      ok: true,
      status: "awaiting_verification",
      proofReference: reference,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not upload proof.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
