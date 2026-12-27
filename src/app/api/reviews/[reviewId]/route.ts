import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { productReviews, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";

const patchReviewSchema = z.object({
  hidden: z.boolean(),
});

async function getOwnedReview(reviewId: string, userId: string) {
  const db = await getDb();
  const review = await db.query.productReviews.findFirst({
    where: eq(productReviews.id, reviewId),
  });
  if (!review) return null;
  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, review.storeId), eq(stores.ownerId, userId)),
  });
  if (!store) return null;
  return { db, review };
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reviewId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { reviewId } = await context.params;
    const owned = await getOwnedReview(reviewId, auth.user.id);
    if (!owned) {
      return NextResponse.json({ error: "Review not found." }, { status: 404 });
    }
    const body = patchReviewSchema.parse(await request.json());
    await owned.db
      .update(productReviews)
      .set({ hidden: body.hidden, updatedAt: new Date().toISOString() })
      .where(eq(productReviews.id, reviewId));
    return NextResponse.json({ ok: true, hidden: body.hidden });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update review.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ reviewId: string }> },
) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { reviewId } = await context.params;
  const owned = await getOwnedReview(reviewId, auth.user.id);
  if (!owned) {
    return NextResponse.json({ error: "Review not found." }, { status: 404 });
  }
  await owned.db
    .delete(productReviews)
    .where(eq(productReviews.id, reviewId));
  return NextResponse.json({ ok: true });
}
