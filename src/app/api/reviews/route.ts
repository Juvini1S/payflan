import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, productReviews, stores } from "@/db/schema";
import { getCustomerSession, requireSession } from "@/lib/auth";
import { getProductReviewsPublic } from "@/lib/reviews.service";

const createReviewSchema = z.object({
  orderId: z.string().min(1),
  orderNumber: z.string().min(3).max(60).optional(),
  authorName: z.string().trim().min(2).max(80),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(600).default(""),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const productId = url.searchParams.get("productId");
  const storeId = url.searchParams.get("storeId");

  if (storeId) {
    const auth = await requireSession();
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const db = await getDb();
    const store = await db.query.stores.findFirst({
      where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found." }, { status: 404 });
    }
    const rows = await db.query.productReviews.findMany({
      where: eq(productReviews.storeId, store.id),
      orderBy: [desc(productReviews.createdAt)],
      limit: 100,
    });
    return NextResponse.json({ reviews: rows });
  }

  if (!productId) {
    return NextResponse.json(
      { error: "productId or storeId is required." },
      { status: 400 },
    );
  }

  const data = await getProductReviewsPublic(productId);
  return NextResponse.json(data);
}

/**
 * Verified buyer review submission: requires a real paid order verified either
 * by its exact orderNumber (from the buyer's /order/[orderId] receipt) or by
 * an active Customer Portal session matching the order's email.
 */
export async function POST(request: Request) {
  try {
    const body = createReviewSchema.parse(await request.json());
    const db = await getDb();

    const order = await db.query.orders.findFirst({
      where: eq(orders.id, body.orderId),
    });
    if (!order || order.status !== "paid") {
      return NextResponse.json(
        { error: "Solo compradores con una orden pagada pueden dejar reseña." },
        { status: 403 },
      );
    }

    const portalSession = await getCustomerSession().catch(() => null);
    const matchesPortal = Boolean(
      portalSession &&
        portalSession.email.trim().toLowerCase() ===
          order.customerEmail.trim().toLowerCase(),
    );
    const matchesOrderNumber = Boolean(
      body.orderNumber &&
        body.orderNumber.trim().toUpperCase() ===
          order.orderNumber.trim().toUpperCase(),
    );

    if (!matchesPortal && !matchesOrderNumber) {
      return NextResponse.json(
        { error: "No pudimos verificar tu compra para publicar esta reseña." },
        { status: 403 },
      );
    }

    const now = new Date().toISOString();
    const existing = await db.query.productReviews.findFirst({
      where: eq(productReviews.orderId, order.id),
    });

    if (existing) {
      await db
        .update(productReviews)
        .set({
          authorName: body.authorName,
          rating: body.rating,
          comment: body.comment,
          updatedAt: now,
        })
        .where(eq(productReviews.id, existing.id));
      return NextResponse.json({
        ok: true,
        review: {
          id: existing.id,
          authorName: body.authorName,
          rating: body.rating,
          comment: body.comment,
          updated: true,
        },
      });
    }

    const id = crypto.randomUUID();
    await db.insert(productReviews).values({
      id,
      storeId: order.storeId,
      productId: order.productId,
      orderId: order.id,
      customerEmail: order.customerEmail.trim().toLowerCase(),
      authorName: body.authorName,
      rating: body.rating,
      comment: body.comment,
      hidden: false,
      createdAt: now,
      updatedAt: now,
    });

    return NextResponse.json(
      {
        ok: true,
        review: {
          id,
          authorName: body.authorName,
          rating: body.rating,
          comment: body.comment,
          updated: false,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo guardar la reseña.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
