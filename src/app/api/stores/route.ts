import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { getPlatformLicenseStatus } from "@/lib/platform-license.service";

const createStoreSchema = z.object({
  name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres.").max(100),
  slug: z
    .string()
    .trim()
    .transform((v) =>
      v
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, ""),
    )
    .pipe(
      z
        .string()
        .min(2, "El slug debe tener al menos 2 caracteres.")
        .max(50, "El slug no puede superar 50 caracteres.")
        .regex(
          /^[a-z0-9-]+$/,
          "El slug solo puede usar letras minúsculas, números y guiones (ej. pay-flan).",
        ),
    ),
  description: z.string().max(500).default(""),
  storeType: z.enum(["digital", "physical", "hybrid"]).default("digital"),
  defaultCurrency: z.string().length(3).default("GTQ"),
  primaryColor: z.string().default("#0f766e"),
  supportEmail: z.string().email().optional(),
});

export async function GET() {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = await getDb();
  const list = await db.query.stores.findMany({
    where: eq(stores.ownerId, auth.user.id),
  });
  return NextResponse.json({ stores: list });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = createStoreSchema.parse(await request.json());
    const db = await getDb();
    const existingStores = await db.query.stores.findMany({
      where: eq(stores.ownerId, auth.user.id),
    });

    const license = await getPlatformLicenseStatus();
    const canMultiStore =
      license.valid && license.features.includes("multi_store");
    const allowedMaxStores: number | null = canMultiStore
      ? license.maxStores
      : 1;

    if (existingStores.length >= 1) {
      if (!canMultiStore) {
        return NextResponse.json(
          {
            error:
              "Creating multiple stores requires an active Pro license with multi_store enabled.",
            code: "PRO_FEATURE_REQUIRED",
          },
          { status: 403 },
        );
      }
      if (
        allowedMaxStores !== null &&
        existingStores.length >= allowedMaxStores
      ) {
        return NextResponse.json(
          {
            error: `Your license allows up to ${allowedMaxStores} stores.`,
            code: "STORE_LIMIT_REACHED",
          },
          { status: 403 },
        );
      }
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(stores).values({
      id,
      ownerId: auth.user.id,
      slug: body.slug.toLowerCase(),
      name: body.name.trim(),
      storeType: body.storeType,
      description: body.description,
      defaultCurrency: body.defaultCurrency.toUpperCase(),
      primaryColor: body.primaryColor,
      supportEmail: body.supportEmail ?? null,
      isDefault: existingStores.length === 0,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    // Reconcile concurrent store creations so parallel POST requests cannot bypass
    // the 1-store free tier or Pro maxStores quota.
    if (allowedMaxStores !== null) {
      const allOwnerStores = await db.query.stores.findMany({
        where: eq(stores.ownerId, auth.user.id),
        orderBy: [asc(stores.createdAt), asc(stores.id)],
      });
      const winners = allOwnerStores.slice(0, allowedMaxStores);
      if (!winners.some((s) => s.id === id)) {
        await db.delete(stores).where(eq(stores.id, id));
        return NextResponse.json(
          {
            error: canMultiStore
              ? `Your license allows up to ${allowedMaxStores} stores.`
              : "Creating multiple stores requires an active Pro license with multi_store enabled.",
            code: canMultiStore ? "STORE_LIMIT_REACHED" : "PRO_FEATURE_REQUIRED",
          },
          { status: 403 },
        );
      }
    }

    const created = await db.query.stores.findFirst({ where: eq(stores.id, id) });
    return NextResponse.json({ store: created }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || "Datos inválidos para crear la tienda." },
        { status: 400 },
      );
    }
    const message = error instanceof Error ? error.message : "Could not create store.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
