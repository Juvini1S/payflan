import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { getStorage } from "@/lib/storage";

const ALLOWED_PROOF_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
]);

function extFromKey(key: string): string {
  const clean = key.split(".").pop()?.toLowerCase() || "bin";
  return /^[a-z0-9]{2,5}$/.test(clean) ? clean : "bin";
}

function inferMimeFromExt(ext: string): string {
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "pdf") return "application/pdf";
  return "application/octet-stream";
}

/**
 * Authenticated merchant-only viewer/download for uploaded bank transfer proofs.
 * Preserves proofs permanently as accounting/audit records.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orderId } = await context.params;
  const db = await getDb();
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
  });
  if (!order || !order.proofFileKey) {
    return NextResponse.json(
      { error: "Comprobante no encontrado." },
      { status: 404 },
    );
  }

  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, order.storeId), eq(stores.ownerId, auth.user.id)),
  });
  if (!store) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const storage = await getStorage();
  const stored = await storage.get(order.proofFileKey);
  if (!stored) {
    return NextResponse.json(
      { error: "El archivo del comprobante no existe en almacenamiento." },
      { status: 404 },
    );
  }

  const ext = extFromKey(order.proofFileKey);
  const safeContentType = ALLOWED_PROOF_MIME.has(stored.contentType)
    ? stored.contentType
    : inferMimeFromExt(ext);
  const safeFilename = `comprobante-${order.orderNumber.replace(/[^a-zA-Z0-9_-]/g, "")}.${ext}`;

  return new NextResponse(Buffer.from(stored.data), {
    status: 200,
    headers: {
      "Content-Type": safeContentType,
      "Content-Disposition": `inline; filename="${safeFilename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
