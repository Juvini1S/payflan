import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { products, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import {
  getClientIp,
  isSafeResourceId,
  logSecurityEvent,
  validateImageUpload,
} from "@/lib/security";
import { getStorage } from "@/lib/storage";

const ALLOWED_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};

const MAX_COVER_BYTES = 3 * 1024 * 1024; // 3 MB

async function getOwnedProduct(productId: string, userId: string) {
  const db = await getDb();
  const product = await db.query.products.findFirst({
    where: eq(products.id, productId),
  });
  if (!product) return null;
  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, product.storeId), eq(stores.ownerId, userId)),
  });
  if (!store) return null;
  return { db, product, store };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const { productId } = await context.params;
  if (!isSafeResourceId(productId)) {
    return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
  }
  const storage = await getStorage();

  for (const [mime, ext] of Object.entries(ALLOWED_MIME)) {
    const obj = await storage.get(`covers/${productId}.${ext}`);
    if (obj) {
      const copy = new Uint8Array(obj.data.byteLength);
      copy.set(obj.data);
      return new Response(copy.buffer, {
        status: 200,
        headers: {
          "Content-Type": obj.contentType || mime,
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        },
      });
    }
  }

  return NextResponse.json({ error: "Cover image not found." }, { status: 404 });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { productId } = await context.params;
    const owned = await getOwnedProduct(productId, auth.user.id);
    if (!owned) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Selecciona una imagen válida (PNG, JPG, WEBP, GIF o SVG)." },
        { status: 400 },
      );
    }

    if (file.size > MAX_COVER_BYTES) {
      return NextResponse.json(
        { error: "La imagen de portada debe pesar 3 MB o menos." },
        { status: 400 },
      );
    }

    const ext = ALLOWED_MIME[file.type];
    if (!ext) {
      return NextResponse.json(
        { error: "Formato no soportado. Usa PNG, JPG, WEBP, GIF o SVG." },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const imageCheck = validateImageUpload(bytes, file.type);
    if (!imageCheck.valid) {
      logSecurityEvent({
        event: "upload_rejected",
        ip: getClientIp(request),
        path: `/api/products/${owned.product.id}/cover`,
        detail: imageCheck.reason,
      });
      return NextResponse.json(
        { error: imageCheck.reason || "Archivo de imagen inválido." },
        { status: 400 },
      );
    }

    const storage = await getStorage();
    for (const oldExt of Object.values(ALLOWED_MIME)) {
      if (oldExt !== ext) {
        await storage.delete(`covers/${owned.product.id}.${oldExt}`).catch(() => {});
      }
    }

    await storage.put(`covers/${owned.product.id}.${ext}`, bytes, {
      contentType: file.type,
    });

    const coverUrl = `/api/products/${owned.product.id}/cover?v=${Date.now()}`;
    await owned.db
      .update(products)
      .set({ coverUrl, updatedAt: new Date().toISOString() })
      .where(eq(products.id, owned.product.id));

    return NextResponse.json({ ok: true, coverUrl }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo subir la portada.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { productId } = await context.params;
  const owned = await getOwnedProduct(productId, auth.user.id);
  if (!owned) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const storage = await getStorage();
  for (const ext of Object.values(ALLOWED_MIME)) {
    await storage.delete(`covers/${owned.product.id}.${ext}`).catch(() => {});
  }

  await owned.db
    .update(products)
    .set({ coverUrl: null, updatedAt: new Date().toISOString() })
    .where(eq(products.id, owned.product.id));

  return NextResponse.json({ ok: true });
}
