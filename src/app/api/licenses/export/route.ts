import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  customers,
  licenseActivations,
  orders,
  productLicenses,
  products,
  stores,
} from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { buildCsv, sanitizeFilenamePart } from "@/lib/csv";

export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const storeId = url.searchParams.get("storeId");
  if (!storeId) {
    return NextResponse.json({ error: "Missing storeId." }, { status: 400 });
  }

  const db = await getDb();
  const store = await db.query.stores.findFirst({
    where: and(eq(stores.id, storeId), eq(stores.ownerId, auth.user.id)),
  });
  if (!store) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }

  const [rows, storeProducts, storeCustomers, storeOrders, activeActivations] =
    await Promise.all([
      db.query.productLicenses.findMany({
        where: eq(productLicenses.storeId, store.id),
        orderBy: [desc(productLicenses.createdAt)],
      }),
      db.query.products.findMany({ where: eq(products.storeId, store.id) }),
      db.query.customers.findMany({ where: eq(customers.storeId, store.id) }),
      db.query.orders.findMany({ where: eq(orders.storeId, store.id) }),
      db.query.licenseActivations.findMany({
        where: and(
          eq(licenseActivations.storeId, store.id),
          isNull(licenseActivations.deactivatedAt),
        ),
      }),
    ]);

  const productMap = new Map(storeProducts.map((p) => [p.id, p]));
  const customerMap = new Map(storeCustomers.map((c) => [c.id, c]));
  const orderMap = new Map(storeOrders.map((o) => [o.id, o]));
  const activationCounts = new Map<string, number>();
  for (const act of activeActivations) {
    activationCounts.set(
      act.licenseId,
      (activationCounts.get(act.licenseId) ?? 0) + 1,
    );
  }

  const headers = [
    "license_key",
    "status",
    "product",
    "plan",
    "customer_name",
    "customer_email",
    "order_number",
    "seat_limit",
    "active_instances",
    "expires_at",
    "created_at",
    "updated_at",
  ];

  const csvRows = rows.map((lic) => {
    const prod = productMap.get(lic.productId);
    const cust = customerMap.get(lic.customerId);
    const ord = orderMap.get(lic.orderId);
    return [
      lic.licenseKey,
      lic.status,
      prod?.name ?? "",
      prod?.licensePlan ?? "",
      cust?.name ?? ord?.customerName ?? "",
      cust?.email ?? ord?.customerEmail ?? "",
      ord?.orderNumber ?? "",
      lic.seatLimit ?? "unlimited",
      activationCounts.get(lic.id) ?? 0,
      lic.expiresAt ?? "",
      lic.createdAt,
      lic.updatedAt,
    ];
  });

  const csv = buildCsv(headers, csvRows);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `licenses-${sanitizeFilenamePart(store.slug)}-${dateStamp}.csv`;

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
