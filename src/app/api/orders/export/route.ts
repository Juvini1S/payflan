import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, products, productVariants, stores } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import {
  buildCsv,
  formatCentsDecimal,
  sanitizeFilenamePart,
} from "@/lib/csv";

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

  const [storeOrders, storeProducts, storeVariants] = await Promise.all([
    db.query.orders.findMany({
      where: eq(orders.storeId, store.id),
      orderBy: [desc(orders.createdAt)],
    }),
    db.query.products.findMany({
      where: eq(products.storeId, store.id),
    }),
    db.query.productVariants.findMany({
      where: eq(productVariants.storeId, store.id),
    }),
  ]);

  const productMap = new Map(storeProducts.map((p) => [p.id, p]));
  const variantMap = new Map(storeVariants.map((v) => [v.id, v]));

  const headers = [
    "order_number",
    "created_at",
    "paid_at",
    "status",
    "product",
    "variant",
    "customer_name",
    "customer_email",
    "gateway",
    "gateway_mode",
    "currency",
    "subtotal",
    "discount",
    "tax",
    "gateway_fee",
    "total",
    "refunded",
    "net_earnings",
    "extra_seats",
    "gateway_payment_id",
    "proof_reference",
  ];

  const rows = storeOrders.map((order) => {
    let feeCents = 0;
    try {
      const parsed = JSON.parse(order.customDataJson || "{}") as Record<
        string,
        unknown
      >;
      const rawFee = Number(parsed?.gateway_fee_cents ?? 0);
      if (Number.isFinite(rawFee) && rawFee > 0) {
        feeCents = Math.min(order.totalCents, Math.round(rawFee));
      }
    } catch {
      feeCents = 0;
    }
    const netEarningsCents = Math.max(
      0,
      order.totalCents - order.refundedCents - feeCents,
    );
    return [
      order.orderNumber,
      order.createdAt,
      order.paidAt ?? "",
      order.status,
      productMap.get(order.productId)?.name ?? "",
      order.variantId ? (variantMap.get(order.variantId)?.name ?? "") : "",
      order.customerName,
      order.customerEmail,
      order.gatewayProvider,
      order.gatewayMode,
      order.currency,
      formatCentsDecimal(order.subtotalCents),
      formatCentsDecimal(order.discountCents),
      formatCentsDecimal(order.taxCents),
      formatCentsDecimal(feeCents),
      formatCentsDecimal(order.totalCents),
      formatCentsDecimal(order.refundedCents),
      formatCentsDecimal(netEarningsCents),
      order.extraSeats,
      order.gatewayPaymentId ?? "",
      order.proofReference ?? "",
    ];
  });

  const csv = buildCsv(headers, rows);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `orders-${sanitizeFilenamePart(store.slug)}-${dateStamp}.csv`;

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
