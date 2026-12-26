import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import { formatMoney } from "@/lib/pricing";
import {
  getClientIp,
  logSecurityEvent,
  validateProofUpload,
} from "@/lib/security";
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
    if (order.gatewayProvider !== "manual_bank_gt") {
      return NextResponse.json(
        { error: "Esta orden no corresponde a transferencia bancaria manual." },
        { status: 400 },
      );
    }
    if (
      order.status !== "pending" &&
      order.status !== "awaiting_verification"
    ) {
      return NextResponse.json(
        { error: "Esta orden ya no acepta comprobantes." },
        { status: 400 },
      );
    }

    // Prevent repeated file/Telegram spam on an order that already has a proof under review
    let orderMeta: Record<string, unknown> = {};
    try {
      orderMeta = JSON.parse(order.customDataJson || "{}") as Record<
        string,
        unknown
      >;
    } catch {
      orderMeta = {};
    }
    const prevUploads = Number(orderMeta.proof_uploads_count ?? 0);
    if (prevUploads >= 2) {
      return NextResponse.json(
        {
          error:
            "Ya recibimos tu comprobante para esta orden y está en revisión. Si necesitas corregirlo, contacta al comercio.",
        },
        { status: 429 },
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let reference = "";
    let proofFileKey: string | null = order.proofFileKey;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      reference = String(formData.get("reference") || "").trim().slice(0, 120);
      const file = formData.get("proof");
      if (file instanceof File && file.size > 0) {
        if (file.size > 5 * 1024 * 1024) {
          return NextResponse.json(
            { error: "Proof file must be 5 MB or smaller." },
            { status: 400 },
          );
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const validation = validateProofUpload(bytes, file.type);
        if (!validation.valid || !validation.ext) {
          logSecurityEvent({
            event: "upload_rejected",
            ip: getClientIp(request),
            path: `/api/checkout/${order.id}/proof`,
            detail: validation.reason,
          });
          return NextResponse.json(
            {
              error:
                validation.reason ||
                "Solo se permiten comprobantes en PNG, JPG, WEBP o PDF.",
            },
            { status: 400 },
          );
        }
        const storage = await getStorage();
        proofFileKey = `proofs/${order.storeId}/${order.id}.${validation.ext}`;
        await storage.put(proofFileKey, bytes, {
          contentType: file.type,
        });
      }
    } else {
      const json = (await request.json()) as { reference?: string };
      reference = String(json.reference || "").trim().slice(0, 120);
    }

    if (!reference && !proofFileKey) {
      return NextResponse.json(
        { error: "Provide a bank reference number or upload a receipt image." },
        { status: 400 },
      );
    }

    orderMeta.proof_uploads_count = prevUploads + 1;

    await db
      .update(orders)
      .set({
        status: "awaiting_verification",
        proofReference: reference || order.proofReference,
        proofFileKey,
        customDataJson: JSON.stringify(orderMeta),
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
