import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { productReviews } from "@/db/schema";

export interface ReviewStats {
  average: number;
  count: number;
}

export interface PublicProductReview {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export function aggregateReviewStats(
  ratings: number[],
): ReviewStats | null {
  if (ratings.length === 0) return null;
  const sum = ratings.reduce((acc, r) => acc + r, 0);
  return {
    average: Math.round((sum / ratings.length) * 10) / 10,
    count: ratings.length,
  };
}

export async function getProductReviewsPublic(
  productId: string,
  limit = 12,
): Promise<{
  stats: ReviewStats | null;
  reviews: PublicProductReview[];
}> {
  const db = await getDb();
  const rows = await db.query.productReviews.findMany({
    where: and(
      eq(productReviews.productId, productId),
      eq(productReviews.hidden, false),
    ),
    orderBy: [desc(productReviews.createdAt)],
    limit: Math.max(limit, 50),
  });

  const stats = aggregateReviewStats(rows.map((r) => r.rating));
  return {
    stats,
    reviews: rows.slice(0, limit).map((r) => ({
      id: r.id,
      authorName: r.authorName,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt,
    })),
  };
}

export async function getReviewStatsByProductIds(
  productIds: string[],
): Promise<Map<string, ReviewStats>> {
  const result = new Map<string, ReviewStats>();
  if (productIds.length === 0) return result;
  const db = await getDb();
  const rows = await db.query.productReviews.findMany({
    where: and(
      inArray(productReviews.productId, productIds),
      eq(productReviews.hidden, false),
    ),
    columns: { productId: true, rating: true },
  });

  const grouped = new Map<string, number[]>();
  for (const row of rows) {
    const arr = grouped.get(row.productId) ?? [];
    arr.push(row.rating);
    grouped.set(row.productId, arr);
  }
  for (const [pid, ratings] of grouped.entries()) {
    const stats = aggregateReviewStats(ratings);
    if (stats) result.set(pid, stats);
  }
  return result;
}

export async function getReviewStatsByStoreIds(
  storeIds: string[],
): Promise<Map<string, ReviewStats>> {
  const result = new Map<string, ReviewStats>();
  if (storeIds.length === 0) return result;
  const db = await getDb();
  const rows = await db.query.productReviews.findMany({
    where: and(
      inArray(productReviews.storeId, storeIds),
      eq(productReviews.hidden, false),
    ),
    columns: { storeId: true, rating: true },
  });

  const grouped = new Map<string, number[]>();
  for (const row of rows) {
    const arr = grouped.get(row.storeId) ?? [];
    arr.push(row.rating);
    grouped.set(row.storeId, arr);
  }
  for (const [sid, ratings] of grouped.entries()) {
    const stats = aggregateReviewStats(ratings);
    if (stats) result.set(sid, stats);
  }
  return result;
}
