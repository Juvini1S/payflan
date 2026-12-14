import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  orders,
  productLicenses,
  subscriptions,
} from "@/db/schema";
import { formatMoney } from "@/lib/pricing";
import { CancelSubscriptionButton } from "@/components/CancelSubscriptionButton";
import { RecoverLicensesForm } from "@/components/RecoverLicensesForm";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BrandLogo } from "@/components/BrandLogo";
import { PoweredByBadge } from "@/components/PoweredByBadge";

export const dynamic = "force-dynamic";

const VERIFIED_PORTAL_STATUSES = [
  "paid",
  "refunded",
  "partially_refunded",
] as const;

export default async function CustomerPortalPage(props: {
  searchParams: Promise<{ email?: string; order?: string }>;
}) {
  const search = await props.searchParams;
  const email = search.email?.trim().toLowerCase() || "";
  const orderNumber = search.order?.trim().toUpperCase() || "";

  let matchedOrders: Array<typeof orders.$inferSelect> = [];
  let matchedLicenses: Array<typeof productLicenses.$inferSelect> = [];
  let matchedSubscriptions: Array<typeof subscriptions.$inferSelect> = [];
  let lookupNotice = "";

  if (email && orderNumber) {
    const db = await getDb();
    const order = await db.query.orders.findFirst({
      where: eq(orders.orderNumber, orderNumber),
    });
    if (order && order.customerEmail.toLowerCase() === email) {
      const isVerifiedPaidOrder = (
        VERIFIED_PORTAL_STATUSES as readonly string[]
      ).includes(order.status);

      if (isVerifiedPaidOrder) {
        matchedOrders = await db.query.orders.findMany({
          where: and(
            eq(orders.customerEmail, email),
            eq(orders.storeId, order.storeId),
            inArray(orders.status, [...VERIFIED_PORTAL_STATUSES]),
          ),
          orderBy: [desc(orders.createdAt)],
          limit: 20,
        });
        if (order.customerId) {
          [matchedLicenses, matchedSubscriptions] = await Promise.all([
            db.query.productLicenses.findMany({
              where: and(
                eq(productLicenses.customerId, order.customerId),
                eq(productLicenses.storeId, order.storeId),
              ),
            }),
            db.query.subscriptions.findMany({
              where: and(
                eq(subscriptions.customerId, order.customerId),
                eq(subscriptions.storeId, order.storeId),
              ),
              orderBy: [desc(subscriptions.createdAt)],
            }),
          ]);
        }
      } else if (order.status === "awaiting_verification") {
        // Only reveal this single unverified manual-transfer order; never list other orders/licenses
        matchedOrders = [order];
      } else {
        lookupNotice =
          "Esta orden aún no tiene un pago confirmado. Usa el número de una orden pagada para acceder a tu historial y licencias.";
      }
    } else {
      lookupNotice =
        "No encontramos una orden confirmada que coincida con ese correo y número de orden.";
    }
  }

  return (
    <div className="min-h-screen bg-[#fafafa] px-6 py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-3 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <BrandLogo size="sm" showText={false} />
            <span>← Volver a la tienda</span>
          </Link>
          <ThemeToggle variant="icon" />
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_8px_30px_rgba(15,23,42,0.05)]">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Portal de Clientes
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ingresa tu correo y número de orden para consultar tus compras, descargas, licencias y suscripciones.
          </p>

          <form method="GET" className="mt-5 grid gap-3 sm:grid-cols-2">
            <input
              type="email"
              name="email"
              required
              defaultValue={email}
              placeholder="tu@correo.com"
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              name="order"
              required
              defaultValue={orderNumber}
              placeholder="ORD-..."
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 font-mono text-sm uppercase"
            />
            <button
              type="submit"
              className="btn-primary sm:col-span-2 rounded-lg py-2.5 text-sm font-medium transition"
            >
              Consultar mis compras
            </button>
          </form>

          {lookupNotice && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
              {lookupNotice}
            </p>
          )}
        </div>

        {matchedOrders.length > 0 && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h2 className="font-bold text-slate-900">Tus órdenes y descargas</h2>
            <div className="mt-3 space-y-2">
              {matchedOrders.map((o) => (
                <Link
                  key={o.id}
                  href={`/order/${o.id}`}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 px-4 py-3 text-sm transition hover:border-teal-300 hover:bg-teal-50/30"
                >
                  <span className="font-mono text-xs font-semibold text-teal-800">
                    {o.orderNumber}
                  </span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatMoney(o.totalCents, o.currency)}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      o.status === "paid"
                        ? "bg-emerald-50 text-emerald-700"
                        : o.status === "awaiting_verification"
                          ? "bg-sky-50 text-sky-700"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {o.status}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {matchedLicenses.length > 0 && (
          <div className="rounded-2xl border border-teal-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h2 className="font-bold text-slate-900">Tus licencias</h2>
            <div className="mt-3 space-y-2">
              {matchedLicenses.map((lic) => (
                <div
                  key={lic.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200/70 bg-gradient-to-r from-emerald-50/70 to-sky-50/70 px-4 py-3 text-sm"
                >
                  <span className="select-all font-mono font-bold text-slate-900">
                    {lic.licenseKey}
                  </span>
                  <span className="text-xs font-medium text-teal-800">
                    1 instancia activa · Asientos: {lic.seatLimit ?? "Ilimitados"} · {lic.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {matchedSubscriptions.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-bold text-slate-900">Tus suscripciones</h2>
            <div className="mt-3 space-y-3">
              {matchedSubscriptions.map((sub) => (
                <div
                  key={sub.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      Suscripción ({sub.gatewayProvider})
                    </p>
                    <p className="text-xs text-slate-500">
                      Estado: <strong>{sub.status}</strong>
                      {sub.currentPeriodEnd
                        ? ` · Renueva: ${new Date(sub.currentPeriodEnd).toLocaleDateString("es-GT")}`
                        : ""}
                    </p>
                  </div>
                  {sub.status !== "cancelled" && sub.status !== "expired" && (
                    <CancelSubscriptionButton
                      subscriptionId={sub.id}
                      email={email}
                      orderNumber={orderNumber}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <RecoverLicensesForm />

        <div className="flex flex-wrap items-center justify-center gap-4 pt-2 text-xs text-slate-500">
          <Link href="/terms" className="hover:text-slate-800 hover:underline">
            Términos de Servicio
          </Link>
          <span>·</span>
          <Link href="/refunds" className="hover:text-slate-800 hover:underline">
            Política de Reembolsos
          </Link>
          <span>·</span>
          <Link href="/privacy" className="hover:text-slate-800 hover:underline">
            Privacidad
          </Link>
        </div>
        <div className="flex justify-center pt-1">
          <PoweredByBadge />
        </div>
      </div>
    </div>
  );
}
