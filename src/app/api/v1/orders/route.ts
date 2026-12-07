import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-auth";

export async function GET(request: Request) {
  const apiKey = await authenticateApiKey(request, "orders:read");
  if (!apiKey) {
    return NextResponse.json({ error: "Unauthorized or missing scope orders:read" }, { status: 401 });
  }

  const db = await getDb();
  const rows = await db.query.orders.findMany({
    where: eq(orders.storeId, apiKey.storeId),
    orderBy: [desc(orders.createdAt)],
  });

  return NextResponse.json({ data: rows });
}
