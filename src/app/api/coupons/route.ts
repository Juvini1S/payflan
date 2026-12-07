import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { coupons, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";

const createCouponSchema = z.object({
  storeId: z.string().min(1),
  code: z.string().min(2).max(40),
  type: z.enum(["percent", "fixed"]),
  value: z.number().int().min(1),
  currency: z.string().length(3).optional(),
  productId: z.string().optional(),
  maxUses: z.number().int().min(1).nullable().optional(),
  startsAt: z.string().datetime().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  active: z.boolean().default(true),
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
  if (!activeStore) return NextResponse.json({ coupons: [] });

  const list = await db.query.coupons.findMany({
    where: eq(coupons.storeId, activeStore.id),
    orderBy: [desc(coupons.createdAt)],
  });
  return NextResponse.json({ coupons: list });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = createCouponSchema.parse(await request.json());
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, body.storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(coupons).values({
      id,
      storeId: store.id,
      code: body.code.trim().toUpperCase(),
      type: body.type,
      value: body.value,
      currency: body.currency?.toUpperCase() ?? null,
      productId: body.productId ?? null,
      maxUses: body.maxUses ?? null,
      usedCount: 0,
      startsAt: body.startsAt ?? null,
      expiresAt: body.expiresAt ?? null,
      active: body.active,
      createdAt: now,
      updatedAt: now,
    });

    const created = await db.query.coupons.findFirst({ where: eq(coupons.id, id) });
    return NextResponse.json({ coupon: created }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create coupon.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
