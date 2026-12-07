import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { productFiles, products, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { getStorage } from "@/lib/storage";

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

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
  return { db, product };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { productId } = await context.params;
  const owned = await getOwnedProduct(productId, auth.user.id);
  if (!owned) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const files = await owned.db.query.productFiles.findMany({
    where: eq(productFiles.productId, productId),
    orderBy: [desc(productFiles.createdAt)],
  });
  return NextResponse.json({ files });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { productId } = await context.params;
    const owned = await getOwnedProduct(productId, auth.user.id);
    if (!owned) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Select a non-empty file to upload." },
        { status: 400 },
      );
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the 50 MB upload limit." },
        { status: 400 },
      );
    }

    const fileId = crypto.randomUUID();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const storageKey = `products/${owned.product.storeId}/${productId}/${fileId}-${safeName}`;
    const storage = await getStorage();
    await storage.put(storageKey, await file.arrayBuffer(), {
      contentType: file.type || "application/octet-stream",
    });

    const now = new Date().toISOString();
    await owned.db.insert(productFiles).values({
      id: fileId,
      productId,
      variantId: null,
      storeId: owned.product.storeId,
      r2Key: storageKey,
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      createdAt: now,
    });

    const created = await owned.db.query.productFiles.findFirst({
      where: eq(productFiles.id, fileId),
    });
    return NextResponse.json({ file: created }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const auth = await requireSession();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { productId } = await context.params;
  const owned = await getOwnedProduct(productId, auth.user.id);
  if (!owned) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const url = new URL(request.url);
  const fileId = url.searchParams.get("fileId");
  if (!fileId) {
    return NextResponse.json({ error: "fileId is required." }, { status: 400 });
  }

  const record = await owned.db.query.productFiles.findFirst({
    where: and(
      eq(productFiles.id, fileId),
      eq(productFiles.productId, productId),
    ),
  });
  if (!record) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const storage = await getStorage();
  await storage.delete(record.r2Key);
  await owned.db.delete(productFiles).where(eq(productFiles.id, record.id));

  return NextResponse.json({ ok: true });
}
