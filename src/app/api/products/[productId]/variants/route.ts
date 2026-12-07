import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { products, productVariants, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";

const createVariantSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(400).default(""),
  priceCents: z.number().int().min(0),
  currency: z.string().length(3).optional(),
  billingInterval: z.enum(["month", "year"]).nullable().optional(),
  seatLimit: z.number().int().min(1).nullable().optional(),
});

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

  const variants = await owned.db.query.productVariants.findMany({
    where: eq(productVariants.productId, productId),
    orderBy: [asc(productVariants.sortOrder)],
  });
  return NextResponse.json({ variants });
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

    const body = createVariantSchema.parse(await request.json());
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    await owned.db.insert(productVariants).values({
      id,
      productId,
      storeId: owned.product.storeId,
      name: body.name.trim(),
      description: body.description,
      priceCents: body.priceCents,
      currency: (body.currency ?? owned.product.currency).toUpperCase(),
      billingInterval:
        body.billingInterval === undefined
          ? owned.product.billingInterval
          : body.billingInterval,
      trialDays: 0,
      seatLimit: body.seatLimit ?? null,
      sortOrder: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    });

    const created = await owned.db.query.productVariants.findFirst({
      where: eq(productVariants.id, id),
    });
    return NextResponse.json({ variant: created }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not add variant.";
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
  const variantId = url.searchParams.get("variantId");
  if (!variantId) {
    return NextResponse.json({ error: "variantId is required." }, { status: 400 });
  }

  await owned.db
    .delete(productVariants)
    .where(
      and(
        eq(productVariants.id, variantId),
        eq(productVariants.productId, productId),
      ),
    );
  return NextResponse.json({ ok: true });
}
