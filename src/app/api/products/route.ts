import { NextResponse } from "next/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { products, productVariants, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { normalizeGitHubRepo } from "@/lib/github-delivery.service";

const variantSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).default(""),
  priceCents: z.number().int().min(0),
  currency: z.string().length(3).optional(),
  billingInterval: z.enum(["month", "year"]).nullable().optional(),
  trialDays: z.number().int().min(0).default(0),
  seatLimit: z.number().int().min(1).nullable().optional(),
  deliveryContent: z.string().optional(),
});

const createProductSchema = z.object({
  storeId: z.string().min(1),
  name: z.string().min(2).max(120),
  slug: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/),
  description: z.string().max(4000).default(""),
  coverUrl: z
    .string()
    .refine(
      (v) => v === "" || v.startsWith("/api/products/") || /^https?:\/\//i.test(v),
      "Cover must be a valid http(s) URL or uploaded product cover path",
    )
    .optional()
    .or(z.literal("")),
  category: z.string().max(60).default("general"),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  pricingModel: z.enum(["one_time", "subscription", "pwyw"]).default("one_time"),
  basePriceCents: z.number().int().min(0),
  compareAtPriceCents: z.number().int().min(0).nullable().optional(),
  minPriceCents: z.number().int().min(0).default(0),
  currency: z.string().length(3).default("GTQ"),
  billingInterval: z.enum(["month", "year"]).nullable().optional(),
  trialDays: z.number().int().min(0).default(0),
  deliveryType: z.enum(["file", "license", "text", "mixed", "physical"]).default("mixed"),
  deliveryContent: z.string().default(""),
  stockQuantity: z.number().int().min(0).nullable().optional(),
  shippingCents: z.number().int().min(0).default(0),
  licenseEnabled: z.boolean().default(false),
  licensePrefix: z.string().min(1).max(8).default("PAY"),
  licenseFormat: z.enum(["key", "ed25519_pro"]).default("key"),
  externalProductId: z.string().max(128).nullable().optional().or(z.literal("")),
  licensePlan: z.string().max(40).nullable().optional().or(z.literal("")),
  licenseFeatures: z.array(z.string()).default([]),
  baseSeatLimit: z.number().int().min(1).nullable().optional(),
  allowExtraSeats: z.boolean().default(false),
  maxExtraSeats: z.number().int().min(1).max(1000).nullable().optional(),
  extraSeatPriceCents: z.number().int().min(0).default(0),
  extraSeatLabel: z.string().max(60).default("Extra seat"),
  redirectUrl: z.string().url().optional().or(z.literal("")),
  githubRepo: z.string().max(120).nullable().optional().or(z.literal("")),
  autoRedirect: z.boolean().default(true),
  orderBumpProductId: z.string().max(80).nullable().optional().or(z.literal("")),
  orderBumpPriceCents: z.number().int().min(0).nullable().optional(),
  orderBumpHeadline: z.string().max(120).nullable().optional().or(z.literal("")),
  orderBumpDescription: z.string().max(300).nullable().optional().or(z.literal("")),
  variants: z.array(variantSchema).default([]),
});

export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const storeId = url.searchParams.get("storeId");

  const db = await getDb();
  const userStores = await db.query.stores.findMany({
    where: eq(stores.ownerId, auth.user.id),
  });
  const activeStore =
    (storeId ? userStores.find((s) => s.id === storeId) : userStores[0]) ?? null;
  if (!activeStore) {
    return NextResponse.json({ products: [] });
  }

  const rows = await db.query.products.findMany({
    where: and(
      eq(products.storeId, activeStore.id),
      ne(products.status, "archived"),
    ),
    orderBy: [desc(products.createdAt)],
  });
  const allVariants = await db.query.productVariants.findMany({
    where: eq(productVariants.storeId, activeStore.id),
  });

  return NextResponse.json({
    storeId: activeStore.id,
    products: rows.map((p) => ({
      ...p,
      variants: allVariants.filter((v) => v.productId === p.id),
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = createProductSchema.parse(await request.json());
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, body.storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const now = new Date().toISOString();
    const productId = crypto.randomUUID();
    const currency = body.currency.toUpperCase();
    const normalizedSlug = body.slug.toLowerCase();

    const existingSlug = await db.query.products.findFirst({
      where: and(
        eq(products.storeId, store.id),
        eq(products.slug, normalizedSlug),
      ),
    });
    if (existingSlug) {
      return NextResponse.json(
        {
          error: `Ya existe un producto con el slug "${normalizedSlug}" en esta tienda. Usa otro slug o edita el producto existente.`,
        },
        { status: 409 },
      );
    }

    const requestedBumpId = body.orderBumpProductId?.trim() || null;
    if (requestedBumpId) {
      const bumpTarget = await db.query.products.findFirst({
        where: and(
          eq(products.id, requestedBumpId),
          eq(products.storeId, store.id),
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

    await db.insert(products).values({
      id: productId,
      storeId: store.id,
      slug: normalizedSlug,
      name: body.name.trim(),
      description: body.description,
      coverUrl: body.coverUrl || null,
      category: body.category,
      status: body.status,
      pricingModel: body.pricingModel,
      basePriceCents: body.basePriceCents,
      compareAtPriceCents:
        body.compareAtPriceCents && body.compareAtPriceCents > 0
          ? body.compareAtPriceCents
          : null,
      minPriceCents: body.minPriceCents,
      currency,
      billingInterval: body.billingInterval ?? null,
      trialDays: body.trialDays,
      deliveryType: body.deliveryType,
      deliveryContent: body.deliveryContent,
      stockQuantity: body.stockQuantity ?? null,
      shippingCents: body.shippingCents ?? 0,
      licenseEnabled: body.licenseEnabled,
      licensePrefix: body.licensePrefix.trim().toUpperCase() || "PAY",
      licenseFormat: body.licenseFormat,
      externalProductId: body.externalProductId || null,
      licensePlan: body.licensePlan || null,
      licenseFeaturesJson: JSON.stringify(body.licenseFeatures ?? []),
      baseSeatLimit: body.baseSeatLimit ?? null,
      allowExtraSeats: body.allowExtraSeats,
      maxExtraSeats: body.allowExtraSeats ? (body.maxExtraSeats ?? null) : null,
      extraSeatPriceCents: body.extraSeatPriceCents,
      extraSeatLabel: body.extraSeatLabel,
      redirectUrl: body.redirectUrl || null,
      githubRepo: normalizeGitHubRepo(body.githubRepo),
      autoRedirect: body.autoRedirect,
      orderBumpProductId: requestedBumpId,
      orderBumpPriceCents:
        requestedBumpId && body.orderBumpPriceCents !== undefined
          ? body.orderBumpPriceCents
          : null,
      orderBumpHeadline: requestedBumpId
        ? body.orderBumpHeadline?.trim() || null
        : null,
      orderBumpDescription: requestedBumpId
        ? body.orderBumpDescription?.trim() || null
        : null,
      createdAt: now,
      updatedAt: now,
    });

    for (let i = 0; i < body.variants.length; i += 1) {
      const v = body.variants[i];
      await db.insert(productVariants).values({
        id: crypto.randomUUID(),
        productId,
        storeId: store.id,
        name: v.name.trim(),
        description: v.description,
        priceCents: v.priceCents,
        currency: (v.currency ?? currency).toUpperCase(),
        billingInterval:
          v.billingInterval === undefined
            ? (body.billingInterval ?? null)
            : v.billingInterval,
        trialDays: v.trialDays,
        seatLimit: v.seatLimit ?? null,
        deliveryContent: v.deliveryContent ?? null,
        sortOrder: i,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    }

    const created = await db.query.products.findFirst({
      where: eq(products.id, productId),
    });
    return NextResponse.json({ product: created }, { status: 201 });
  } catch (error) {
    const rawMessage =
      error instanceof Error ? error.message : "No se pudo crear el producto.";
    if (/UNIQUE constraint|uniq_product_store_slug/i.test(rawMessage)) {
      return NextResponse.json(
        { error: "Ya existe un producto con ese slug en esta tienda." },
        { status: 409 },
      );
    }
    const safeMessage = rawMessage.startsWith("Failed query:")
      ? "No se pudo crear el producto. Revisa que el slug no esté duplicado."
      : rawMessage;
    return NextResponse.json({ error: safeMessage }, { status: 400 });
  }
}
