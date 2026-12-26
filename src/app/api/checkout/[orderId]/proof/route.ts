import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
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
    const prevCustomDataJson = order.customDataJson;
    let orderMeta: Record<string, unknown> = {};
    try {
      orderMeta = JSON.parse(prevCustomDataJson || "{}") as Record<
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
    let validatedFile: { bytes: Uint8Array; ext: string; mime: string } | null = null;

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
        validatedFile = { bytes, ext: validation.ext, mime: file.type };
        proofFileKey = `proofs/${order.storeId}/${order.id}.${validation.ext}`;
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

    // Atomically claim an upload slot via compare-and-swap BEFORE writing to storage
    // or alerting Telegram, preventing parallel spam from bypassing the 2-upload cap.
    const claimed = await db
      .update(orders)
      .set({
        status: "awaiting_verification",
        proofReference: reference || order.proofReference,
        proofFileKey,
        customDataJson: JSON.stringify(orderMeta),
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(orders.id, order.id),
          inArray(orders.status, ["pending", "awaiting_verification"]),
          eq(orders.customDataJson, prevCustomDataJson),
        ),
      )
      .returning({ id: orders.id });

    if (claimed.length === 0) {
      return NextResponse.json(
        {
          error:
            "Ya hay otro comprobante procesándose para esta orden. Espera unos segundos e intenta de nuevo.",
        },
        { status: 409 },
      );
    }

    if (validatedFile && proofFileKey) {
      try {
        const storage = await getStorage();
        await storage.put(proofFileKey, validatedFile.bytes, {
          contentType: validatedFile.mime,
        });
      } catch (storageErr) {
        await db
          .update(orders)
          .set({
            status: order.status,
            proofReference: order.proofReference,
            proofFileKey: order.proofFileKey,
            customDataJson: prevCustomDataJson,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(orders.id, order.id));
        throw storageErr;
      }
    }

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
