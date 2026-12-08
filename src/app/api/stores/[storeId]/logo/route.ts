import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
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

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

export async function GET(
  _request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const { storeId } = await context.params;
  if (!isSafeResourceId(storeId)) {
    return NextResponse.json({ error: "Invalid store ID." }, { status: 400 });
  }
  const storage = await getStorage();

  // Try common extensions stored under logos/<storeId>.<ext>
  for (const [mime, ext] of Object.entries(ALLOWED_MIME)) {
    const obj = await storage.get(`logos/${storeId}.${ext}`);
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

  return NextResponse.json({ error: "Logo not found." }, { status: 404 });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { storeId } = await context.params;
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Selecciona una imagen válida (PNG, JPG, WEBP o SVG)." },
        { status: 400 },
      );
    }

    if (file.size > MAX_LOGO_BYTES) {
      return NextResponse.json(
        { error: "El logo debe pesar 2 MB o menos." },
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
        path: `/api/stores/${store.id}/logo`,
        detail: imageCheck.reason,
      });
      return NextResponse.json(
        { error: imageCheck.reason || "Archivo de imagen inválido." },
        { status: 400 },
      );
    }

    const storage = await getStorage();
    // Clean previous logo extensions for this store
    for (const oldExt of Object.values(ALLOWED_MIME)) {
      if (oldExt !== ext) {
        await storage.delete(`logos/${store.id}.${oldExt}`).catch(() => {});
      }
    }

    await storage.put(`logos/${store.id}.${ext}`, bytes, {
      contentType: file.type,
    });

    const logoUrl = `/api/stores/${store.id}/logo?v=${Date.now()}`;
    await db
      .update(stores)
      .set({ logoUrl, updatedAt: new Date().toISOString() })
      .where(eq(stores.id, store.id));

    return NextResponse.json({ ok: true, logoUrl }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo subir el logo.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ storeId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { storeId } = await context.params;
  const db = await getDb();
  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
  });
  if (!store) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }

  const storage = await getStorage();
  for (const ext of Object.values(ALLOWED_MIME)) {
    await storage.delete(`logos/${store.id}.${ext}`).catch(() => {});
  }

  await db
    .update(stores)
    .set({ logoUrl: null, updatedAt: new Date().toISOString() })
    .where(eq(stores.id, store.id));

  return NextResponse.json({ ok: true });
}
