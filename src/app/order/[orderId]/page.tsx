import { notFound } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, productFiles, productLicenses, products } from "@/db/schema";
import { formatMoney } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export default async function OrderStatusPage(props: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await props.params;
  const db = await getDb();
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
  });
  if (!order) notFound();

  const [product, license, files] = await Promise.all([
    db.query.products.findFirst({ where: eq(products.id, order.productId) }),
    db.query.productLicenses.findFirst({
      where: eq(productLicenses.orderId, order.id),
    }),
    db.query.productFiles.findMany({
      where: eq(productFiles.productId, order.productId),
    }),
  ]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50/55 via-[#f8fafc] to-sky-50/65 p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
        <div className="flex items-center justify-between gap-2">
          <p className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600">
            {order.orderNumber}
          </p>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              order.status === "paid"
                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
                : order.status === "awaiting_verification"
                  ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200/80"
                  : "bg-slate-100 text-slate-600"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                order.status === "paid"
                  ? "bg-emerald-500"
                  : order.status === "awaiting_verification"
                    ? "bg-sky-500"
                    : "bg-slate-400"
              }`}
            />
            {order.status}
          </span>
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          {order.status === "paid"
            ? "¡Pago confirmado!"
            : order.status === "awaiting_verification"
              ? "Comprobante en revisión"
              : `Estado de orden: ${order.status}`}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {product?.name} —{" "}
          <strong className="text-slate-900">
            {formatMoney(order.totalCents, order.currency)}
          </strong>
        </p>

        {order.status === "paid" && license && (
          <div className="mt-6 rounded-2xl border border-teal-200/80 bg-gradient-to-br from-emerald-50/80 to-sky-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-800">
              Tu llave de licencia
            </p>
            <p className="mt-1.5 select-all break-all font-mono text-base font-bold text-slate-900">
              {license.licenseKey}
            </p>
            <p className="mt-1.5 text-xs text-teal-800">
              Límite de dispositivos:{" "}
              {license.seatLimit === null ? "Ilimitado" : license.seatLimit}
            </p>
          </div>
        )}

        {order.status === "paid" && files.length > 0 && (
          <div className="mt-5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Descargas disponibles
            </p>
            {files.map((file) => (
              <a
                key={file.id}
                href={`/api/downloads/${file.id}?orderId=${encodeURIComponent(order.id)}`}
                className="flex items-center justify-between rounded-xl border border-slate-200/80 px-4 py-3 text-sm font-medium text-slate-800 transition hover:border-teal-300 hover:bg-teal-50/40"
              >
                <span className="truncate pr-3">{file.filename}</span>
                <span className="shrink-0 text-xs font-semibold text-teal-700">
                  Descargar ↓
                </span>
              </a>
            ))}
          </div>
        )}

        {order.status === "paid" && product?.deliveryContent && (
          <div className="mt-4 whitespace-pre-wrap rounded-xl border border-slate-200/70 bg-slate-50/80 p-4 text-sm text-slate-700">
            {product.deliveryContent}
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-3 text-sm">
          <Link
            href="/portal"
            className="rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 px-4 py-2.5 font-semibold text-white shadow-xs transition hover:opacity-95"
          >
            Ir al Portal de Clientes
          </Link>
          <Link
            href="/"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Inicio
          </Link>
        </div>
      </div>
    </div>
  );
}
