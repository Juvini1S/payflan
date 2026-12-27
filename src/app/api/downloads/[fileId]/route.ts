import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, productFiles, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import {
  parseCartItemsSnapshot,
  parseOrderBumpSnapshot,
} from "@/lib/order-bump";
import { sanitizeDownloadFilename } from "@/lib/security";
import { getStorage } from "@/lib/storage";

/**
 * Secure file download for paid customers (`?orderId=<id>`) or store owner.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  const { fileId } = await context.params;
  const db = await getDb();
  const fileRecord = await db.query.productFiles.findFirst({
    where: eq(productFiles.id, fileId),
  });
  if (!fileRecord) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  let authorized = false;

  // 1. Check merchant owner session
  const auth = await requireSession();
  if (auth) {
    const store = await db.query.stores.findFirst({
      where: and(
        eq(stores.id, fileRecord.storeId),
        eq(stores.ownerId, auth.user.id),
      ),
    });
    if (store) authorized = true;
  }

  // 2. Check paid order entitlement (main product, matching variant, or attached Order Bump / cart item)
  if (!authorized) {
    const url = new URL(request.url);
    const orderId = url.searchParams.get("orderId");
    if (orderId) {
      const order = await db.query.orders.findFirst({
        where: and(
          eq(orders.id, orderId),
          eq(orders.storeId, fileRecord.storeId),
          eq(orders.status, "paid"),
        ),
      });
      if (order) {
        if (
          order.productId === fileRecord.productId &&
          (!fileRecord.variantId || order.variantId === fileRecord.variantId)
        ) {
          authorized = true;
        } else {
          const bump = parseOrderBumpSnapshot(order.customDataJson);
          if (
            bump &&
            bump.productId === fileRecord.productId &&
            !fileRecord.variantId
          ) {
            authorized = true;
          } else {
            const cartItems = parseCartItemsSnapshot(order.customDataJson);
            if (
              !fileRecord.variantId &&
              cartItems.some((ci) => ci.productId === fileRecord.productId)
            ) {
              authorized = true;
            }
          }
        }
      }
    }
  }

  if (!authorized) {
    return NextResponse.json(
      { error: "You do not have access to download this file." },
      { status: 403 },
    );
  }

  const storage = await getStorage();
  const obj = await storage.get(fileRecord.r2Key);
  if (!obj) {
    return NextResponse.json(
      { error: "File contents missing in storage." },
      { status: 404 },
    );
  }

  const safeFilename = sanitizeDownloadFilename(fileRecord.filename);
  return new Response(Buffer.from(obj.data), {
    status: 200,
    headers: {
      "Content-Type": fileRecord.mimeType || obj.contentType,
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Content-Length": String(obj.data.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
