import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, products, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { normalizeGitHubRepo } from "@/lib/github-delivery.service";

const updateProductSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  category: z.string().max(60).optional(),
  description: z.string().max(4000).optional(),
  coverUrl: z
    .string()
    .refine(
      (v) => v === "" || v.startsWith("/api/products/") || /^https?:\/\//i.test(v),
      "Cover must be a valid http(s) URL or uploaded product cover path",
    )
    .nullable()
    .optional()
    .or(z.literal("")),
  status: z.enum(["draft", "published", "archived"]).optional(),
  basePriceCents: z.number().int().min(0).optional(),
  compareAtPriceCents: z.number().int().min(0).nullable().optional(),
  minPriceCents: z.number().int().min(0).optional(),
  currency: z.string().length(3).optional(),
  deliveryType: z.enum(["file", "license", "text", "mixed", "physical"]).optional(),
  deliveryContent: z.string().max(10000).optional(),
  stockQuantity: z.number().int().min(0).nullable().optional(),
  shippingCents: z.number().int().min(0).optional(),
  licenseEnabled: z.boolean().optional(),
  licensePrefix: z.string().min(1).max(8).optional(),
  licenseFormat: z.enum(["key", "ed25519_pro"]).optional(),
  externalProductId: z.string().max(128).nullable().optional().or(z.literal("")),
  licensePlan: z.string().max(40).nullable().optional().or(z.literal("")),
  licenseFeatures: z.array(z.string()).optional(),
  baseSeatLimit: z.number().int().min(1).nullable().optional(),
  allowExtraSeats: z.boolean().optional(),
  maxExtraSeats: z.number().int().min(1).max(1000).nullable().optional(),
  extraSeatPriceCents: z.number().int().min(0).optional(),
  extraSeatLabel: z.string().max(60).optional(),
  redirectUrl: z.string().url().nullable().optional().or(z.literal("")),
  githubRepo: z.string().max(120).nullable().optional().or(z.literal("")),
  orderBumpProductId: z.string().max(80).nullable().optional().or(z.literal("")),
  orderBumpPriceCents: z.number().int().min(0).nullable().optional(),
  orderBumpHeadline: z.string().max(120).nullable().optional().or(z.literal("")),
  orderBumpDescription: z.string().max(300).nullable().optional().or(z.literal("")),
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
  return { db, product, store };
}

export async function PATCH(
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

    const body = updateProductSchema.parse(await request.json());
    const now = new Date().toISOString();

    let resolvedBumpId: string | null | undefined;
    if (body.orderBumpProductId !== undefined) {
      const cleaned = body.orderBumpProductId?.trim() || null;
      if (cleaned) {
        if (cleaned === productId) {
          return NextResponse.json(
            { error: "Un producto no puede ser su propio Order Bump." },
            { status: 400 },
          );
        }
        const bumpTarget = await owned.db.query.products.findFirst({
          where: and(
            eq(products.id, cleaned),
            eq(products.storeId, owned.store.id),
            ne(products.status, "archived"),
          ),
        });
        if (!bumpTarget) {
          return NextResponse.json(
            { error: "El producto seleccionado para Order Bump no existe en esta tienda." },
            { status: 400 },
          );
        }
        if (bumpTarget.pricingModel !== "one_time") {
          return NextResponse.json(
            { error: "El Order Bump debe ser un producto de pago único (one-time)." },
            { status: 400 },
          );
        }
      }
      resolvedBumpId = cleaned;
    }

    await owned.db
      .update(products)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.category !== undefined
          ? { category: body.category.trim() || "general" }
          : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.coverUrl !== undefined
          ? { coverUrl: body.coverUrl || null }
          : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.basePriceCents !== undefined
          ? { basePriceCents: body.basePriceCents }
          : {}),
        ...(body.compareAtPriceCents !== undefined
          ? {
              compareAtPriceCents:
                body.compareAtPriceCents && body.compareAtPriceCents > 0
                  ? body.compareAtPriceCents
                  : null,
            }
          : {}),
        ...(body.minPriceCents !== undefined
          ? { minPriceCents: body.minPriceCents }
          : {}),
        ...(body.currency !== undefined
          ? { currency: body.currency.toUpperCase() }
          : {}),
        ...(body.deliveryType !== undefined
          ? { deliveryType: body.deliveryType }
          : {}),
        ...(body.deliveryContent !== undefined
          ? { deliveryContent: body.deliveryContent }
          : {}),
        ...(body.stockQuantity !== undefined
          ? { stockQuantity: body.stockQuantity }
          : {}),
        ...(body.shippingCents !== undefined
          ? { shippingCents: body.shippingCents }
          : {}),
        ...(body.licenseEnabled !== undefined
          ? { licenseEnabled: body.licenseEnabled }
          : {}),
        ...(body.licensePrefix !== undefined
          ? { licensePrefix: body.licensePrefix.trim().toUpperCase() || "PAY" }
          : {}),
        ...(body.licenseFormat !== undefined
          ? { licenseFormat: body.licenseFormat }
          : {}),
        ...(body.externalProductId !== undefined
          ? { externalProductId: body.externalProductId || null }
          : {}),
        ...(body.licensePlan !== undefined
          ? { licensePlan: body.licensePlan || null }
          : {}),
        ...(body.licenseFeatures !== undefined
          ? { licenseFeaturesJson: JSON.stringify(body.licenseFeatures) }
          : {}),
        ...(body.baseSeatLimit !== undefined
          ? { baseSeatLimit: body.baseSeatLimit }
          : {}),
        ...(body.allowExtraSeats !== undefined
          ? { allowExtraSeats: body.allowExtraSeats }
          : {}),
        ...(body.maxExtraSeats !== undefined
          ? { maxExtraSeats: body.maxExtraSeats }
          : {}),
        ...(body.extraSeatPriceCents !== undefined
          ? { extraSeatPriceCents: body.extraSeatPriceCents }
          : {}),
        ...(body.extraSeatLabel !== undefined
          ? { extraSeatLabel: body.extraSeatLabel }
          : {}),
        ...(body.redirectUrl !== undefined
          ? { redirectUrl: body.redirectUrl || null }
          : {}),
        ...(body.githubRepo !== undefined
          ? { githubRepo: normalizeGitHubRepo(body.githubRepo) }
          : {}),
        ...(resolvedBumpId !== undefined
          ? { orderBumpProductId: resolvedBumpId }
          : {}),
        ...(body.orderBumpPriceCents !== undefined
          ? { orderBumpPriceCents: resolvedBumpId === null ? null : body.orderBumpPriceCents }
          : resolvedBumpId === null
            ? { orderBumpPriceCents: null }
            : {}),
        ...(body.orderBumpHeadline !== undefined
          ? {
              orderBumpHeadline:
                resolvedBumpId === null
                  ? null
                  : body.orderBumpHeadline?.trim() || null,
            }
          : resolvedBumpId === null
            ? { orderBumpHeadline: null }
            : {}),
        ...(body.orderBumpDescription !== undefined
          ? {
              orderBumpDescription:
                resolvedBumpId === null
                  ? null
                  : body.orderBumpDescription?.trim() || null,
            }
          : resolvedBumpId === null
            ? { orderBumpDescription: null }
            : {}),
        updatedAt: now,
      })
      .where(eq(products.id, productId));

    const updated = await owned.db.query.products.findFirst({
      where: eq(products.id, productId),
    });
    return NextResponse.json({ product: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update product.";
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

  const existingOrder = await owned.db.query.orders.findFirst({
    where: eq(orders.productId, productId),
  });

  if (!existingOrder) {
    await owned.db.delete(products).where(eq(products.id, productId));
    return NextResponse.json({ ok: true, status: "deleted" });
  }

  // Product has historical orders: archive it and free up its slug for reuse
  const archivedSlug = `${owned.product.slug}-archived-${Date.now().toString(36)}`;
  await owned.db
    .update(products)
    .set({
      status: "archived",
      slug: archivedSlug,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(products.id, productId));

  return NextResponse.json({ ok: true, status: "archived" });
}
