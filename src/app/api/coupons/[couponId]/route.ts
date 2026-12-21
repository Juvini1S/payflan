import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { coupons, orders, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";

const updateCouponSchema = z.object({
  active: z.boolean().optional(),
  maxUses: z.number().int().min(1).nullable().optional(),
});

async function findOwnedCoupon(couponId: string, ownerId: string) {
  const db = await getDb();
  const coupon = await db.query.coupons.findFirst({
    where: eq(coupons.id, couponId),
  });
  if (!coupon) return null;

  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, coupon.storeId), eq(stores.ownerId, ownerId)),
  });
  if (!store) return null;

  return { db, coupon };
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ couponId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { couponId } = await context.params;
    const found = await findOwnedCoupon(couponId, auth.user.id);
    if (!found) {
      return NextResponse.json({ error: "Coupon not found." }, { status: 404 });
    }

    const body = updateCouponSchema.parse(await request.json());
    const now = new Date().toISOString();
    await found.db
      .update(coupons)
      .set({
        ...(body.active !== undefined ? { active: body.active } : {}),
        ...(body.maxUses !== undefined ? { maxUses: body.maxUses } : {}),
        updatedAt: now,
      })
      .where(eq(coupons.id, couponId));

    const updated = await found.db.query.coupons.findFirst({
      where: eq(coupons.id, couponId),
    });
    return NextResponse.json({ coupon: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update coupon.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ couponId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { couponId } = await context.params;
    const found = await findOwnedCoupon(couponId, auth.user.id);
    if (!found) {
      return NextResponse.json({ error: "Coupon not found." }, { status: 404 });
    }

    // Detach from historical orders so foreign keys never block coupon cleanup
    await found.db
      .update(orders)
      .set({ couponId: null })
      .where(eq(orders.couponId, couponId));

    await found.db.delete(coupons).where(eq(coupons.id, couponId));
    return NextResponse.json({ deleted: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not delete coupon.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
