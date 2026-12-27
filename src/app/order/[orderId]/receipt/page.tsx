import { notFound } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  orders,
  productLicenses,
  products,
  productVariants,
  stores,
} from "@/db/schema";
import { formatMoney } from "@/lib/pricing";
import { getServerLocale } from "@/lib/i18n.server";
import { parseOrderBumpSnapshot } from "@/lib/order-bump";
import { PrintReceiptButton } from "@/components/PrintReceiptButton";

export const dynamic = "force-dynamic";

export default async function OrderReceiptPage(props: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await props.params;
  const db = await getDb();
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
  });
  if (!order) notFound();

  const [store, product, variant, orderLicenses, locale] = await Promise.all([
    db.query.stores.findFirst({ where: eq(stores.id, order.storeId) }),
    db.query.products.findFirst({ where: eq(products.id, order.productId) }),
    order.variantId
      ? db.query.productVariants.findFirst({
          where: eq(productVariants.id, order.variantId),
        })
      : Promise.resolve(null),
    db.query.productLicenses.findMany({
      where: eq(productLicenses.orderId, order.id),
    }),
    getServerLocale(),
  ]);
  const isEs = locale === "es";

  const orderBump = parseOrderBumpSnapshot(order.customDataJson);
  let gatewayFeeCents = 0;
  let taxId = "";
  let taxName = "";
  let cartItems: Array<{
    productId: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
  }> = [];

  if (order.customDataJson) {
    try {
      const meta = JSON.parse(order.customDataJson) as Record<string, unknown>;
      const rawFee = Number(meta.gateway_fee_cents ?? 0);
      if (Number.isFinite(rawFee) && rawFee > 0) {
        gatewayFeeCents = Math.min(order.totalCents, Math.round(rawFee));
      }
      if (typeof meta.tax_id === "string") taxId = meta.tax_id.trim();
      if (typeof meta.tax_name === "string") taxName = meta.tax_name.trim();
      if (typeof meta.cart_items === "string") {
        const parsedCart = JSON.parse(meta.cart_items);
        if (Array.isArray(parsedCart)) cartItems = parsedCart;
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  const paidDate = new Date(order.paidAt ?? order.createdAt).toLocaleDateString(
    isEs ? "es-GT" : "en-US",
    { year: "numeric", month: "short", day: "numeric" },
  );

  const brandColor = store?.primaryColor || "#059669";
  const mainLineCents = Math.max(
    0,
    order.subtotalCents - (orderBump?.priceCents ?? 0),
  );

  return (
    <div className="min-h-screen bg-[#f8fafc] px-4 py-8 text-slate-900 print:bg-white print:p-0">
      <style>{`@media print { .no-print { display: none !important; } body { background: #ffffff !important; } }`}</style>

      {/* Top Action Bar (hidden when printing to PDF) */}
      <div className="no-print mx-auto mb-4 flex max-w-2xl flex-wrap items-center justify-between gap-3">
        <Link
          href={`/order/${order.id}`}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline"
        >
          ← {isEs ? "Volver a la orden" : "Back to order"}
        </Link>
        <PrintReceiptButton
          label={isEs ? "Descargar / Imprimir PDF" : "Save / Print PDF"}
        />
      </div>

      {/* Printable Swiss-style Official Receipt Sheet */}
      <article className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs print:max-w-none print:rounded-none print:border-0 print:shadow-none">
        <div className="h-1 w-full" style={{ backgroundColor: brandColor }} />

        <div className="space-y-6 p-6 sm:p-10">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
            <div className="flex items-center gap-3.5">
              {store?.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt={store.name}
                  className="h-10 w-10 rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <span
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold text-white"
                  style={{ backgroundColor: brandColor }}
                >
                  {(store?.name || "P").slice(0, 1).toUpperCase()}
                </span>
              )}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  {isEs ? "Comprobante de compra" : "Purchase receipt"}
                </p>
                <h1 className="text-lg font-bold tracking-tight text-slate-950">
                  {store?.name || "PayFlan Store"}
                </h1>
                {store?.supportEmail && (
                  <p className="text-xs text-slate-500">{store.supportEmail}</p>
                )}
              </div>
            </div>

            <div className="text-left font-mono text-xs sm:text-right">
              <p className="font-bold text-slate-900">{order.orderNumber}</p>
              <p className="mt-0.5 text-slate-500">{paidDate}</p>
              <p
                className={`mt-1 font-sans text-xs font-semibold ${
                  order.status === "paid"
                    ? "text-emerald-700"
                    : order.status === "refunded"
                      ? "text-amber-700"
                      : "text-slate-600"
                }`}
              >
                {isEs ? "Estado:" : "Status:"}{" "}
                <span className="capitalize">
                  {order.status === "paid"
                    ? isEs ? "Pagado" : "Paid"
                    : order.status}
                </span>
              </p>
            </div>
          </div>

          {/* Buyer & Payment Meta */}
          <div className="grid gap-4 text-xs sm:grid-cols-2">
            <div>
              <p className="font-semibold uppercase tracking-wider text-slate-400">
                {isEs ? "Comprador" : "Billed to"}
              </p>
              <p className="mt-1 font-semibold text-slate-900">
                {taxName || order.customerName?.trim() || order.customerEmail}
              </p>
              <p className="text-slate-600">{order.customerEmail}</p>
              {taxId && (
                <p className="mt-1 font-mono text-slate-700">
                  {isEs ? "NIT / Tax ID:" : "Tax ID:"}{" "}
                  <strong className="text-slate-950">{taxId}</strong>
                </p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="font-semibold uppercase tracking-wider text-slate-400">
                {isEs ? "Método de pago" : "Payment method"}
              </p>
              <p className="mt-1 font-semibold capitalize text-slate-900">
                {order.gatewayProvider.replace(/_/g, " ")}
              </p>
              <p className="font-mono text-slate-500">
                {isEs ? "Moneda:" : "Currency:"} {order.currency}
              </p>
            </div>
          </div>

          {/* Itemized Ledger */}
          <table className="w-full text-xs">
            <thead>
              <tr className="border-y border-slate-200 text-slate-500">
                <th className="py-2.5 text-left font-semibold">
                  {isEs ? "Descripción" : "Description"}
                </th>
                <th className="py-2.5 text-right font-semibold">
                  {isEs ? "Importe" : "Amount"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cartItems.length > 0 ? (
                cartItems.map((it) => (
                  <tr key={it.productId}>
                    <td className="py-3">
                      <p className="font-semibold text-slate-900">{it.name}</p>
                      <p className="text-slate-500">
                        {isEs ? "Cantidad:" : "Qty:"} {it.quantity}
                      </p>
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-900">
                      {formatMoney(
                        it.unitPriceCents * it.quantity,
                        order.currency,
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="py-3">
                    <p className="font-semibold text-slate-900">
                      {product?.name || "Producto"}
                      {variant ? ` — ${variant.name}` : ""}
                    </p>
                    <p className="text-slate-500">
                      {(order.quantity ?? 1) > 1
                        ? `${isEs ? "Cantidad:" : "Qty:"} ${order.quantity}`
                        : order.extraSeats > 0
                          ? `${isEs ? "Incluye" : "Includes"} +${order.extraSeats} ${isEs ? "asientos extra" : "extra seats"}`
                          : isEs
                            ? "Entrega digital / servicio"
                            : "Digital / product delivery"}
                    </p>
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(mainLineCents, order.currency)}
                  </td>
                </tr>
              )}

              {orderBump && (
                <tr>
                  <td className="py-3">
                    <p className="font-semibold text-slate-900">
                      {orderBump.name}
                    </p>
                    <p className="text-slate-500">
                      {isEs ? "Oferta adicional (Order Bump)" : "Order Bump add-on"}
                    </p>
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(orderBump.priceCents, order.currency)}
                  </td>
                </tr>
              )}

              {order.discountCents > 0 && (
                <tr>
                  <td className="py-3 text-emerald-700">
                    {isEs ? "Descuento aplicado" : "Discount"}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-emerald-700">
                    -{formatMoney(order.discountCents, order.currency)}
                  </td>
                </tr>
              )}

              {order.shippingCents > 0 && (
                <tr>
                  <td className="py-3 text-slate-600">
                    {isEs ? "Envío" : "Shipping"}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(order.shippingCents, order.currency)}
                  </td>
                </tr>
              )}

              {gatewayFeeCents > 0 && (
                <tr>
                  <td className="py-3 text-slate-500">
                    {isEs ? "Comisión de pasarela" : "Payment processing fee"}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-slate-700">
                    {formatMoney(gatewayFeeCents, order.currency)}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-900/15">
                <td className="pt-4 text-sm font-bold text-slate-950">
                  {isEs ? "Total pagado" : "Total paid"}
                </td>
                <td className="pt-4 text-right font-mono text-base font-extrabold tabular-nums text-slate-950">
                  {formatMoney(order.totalCents, order.currency)}
                </td>
              </tr>
              {order.refundedCents > 0 && (
                <tr>
                  <td className="pt-1.5 text-xs font-medium text-amber-700">
                    {isEs ? "Reembolsado" : "Refunded"}
                  </td>
                  <td className="pt-1.5 text-right font-mono text-xs font-semibold tabular-nums text-amber-700">
                    -{formatMoney(order.refundedCents, order.currency)}
                  </td>
                </tr>
              )}
            </tfoot>
          </table>

          {order.status === "paid" && orderLicenses.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <p className="font-semibold uppercase tracking-wider text-slate-500">
                {isEs ? "Licencias emitidas" : "Issued licenses"}
              </p>
              <ul className="mt-2 space-y-1 font-mono text-[11px] text-slate-800">
                {orderLicenses.map((lic) => (
                  <li key={lic.id} className="break-all">
                    {lic.licenseKey.startsWith("PAYLIC1.")
                      ? `${lic.licenseKey.slice(0, 22)}...${lic.licenseKey.slice(-10)} (Ed25519 Pro)`
                      : lic.licenseKey}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Footer Note */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-[11px] text-slate-500">
            <span>
              {isEs
                ? "Comprobante de compra emitido electrónicamente."
                : "Electronic purchase receipt."}
            </span>
            <span className="font-mono">#{order.orderNumber}</span>
          </div>
        </div>
      </article>
    </div>
  );
}
