import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-auth";

export async function GET(request: Request) {
  const apiKey = await authenticateApiKey(request, "products:read");
  if (!apiKey) {
    return NextResponse.json({ error: "Unauthorized or missing scope products:read" }, { status: 401 });
  }

  const db = await getDb();
  const rows = await db.query.products.findMany({
    where: eq(products.storeId, apiKey.storeId),
    orderBy: [desc(products.createdAt)],
  });

  return NextResponse.json({ data: rows });
}
