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
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="font-mono text-xs text-slate-500">{order.orderNumber}</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          {order.status === "paid"
            ? "¡Pago confirmado!"
            : order.status === "awaiting_verification"
              ? "Comprobante en revisión"
              : `Estado de orden: ${order.status}`}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {product?.name} —{" "}
          <strong>{formatMoney(order.totalCents, order.currency)}</strong>
        </p>

        {order.status === "paid" && license && (
          <div className="mt-6 rounded-xl border border-teal-200 bg-teal-50 p-4">
            <p className="text-xs font-semibold uppercase text-teal-800">
              Tu llave de licencia
            </p>
            <p className="mt-1 select-all font-mono text-lg font-bold text-teal-950">
              {license.licenseKey}
            </p>
            <p className="mt-1 text-xs text-teal-800">
              Límite de dispositivos:{" "}
              {license.seatLimit === null ? "Ilimitado" : license.seatLimit}
            </p>
          </div>
        )}

        {order.status === "paid" && files.length > 0 && (
          <div className="mt-5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Descargas disponibles
            </p>
            {files.map((file) => (
              <a
                key={file.id}
                href={`/api/downloads/${file.id}?orderId=${encodeURIComponent(order.id)}`}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50"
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
          <div className="mt-4 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            {product.deliveryContent}
          </div>
        )}

        <div className="mt-6 flex gap-3 text-sm">
          <Link
            href="/portal"
            className="rounded-xl bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800"
          >
            Ir al Portal de Clientes
          </Link>
          <Link
            href="/"
            className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
          >
            Inicio
          </Link>
        </div>
      </div>
    </div>
  );
}
