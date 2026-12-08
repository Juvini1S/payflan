import Link from "next/link";
import { desc, eq } from "drizzle-orm";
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

export const dynamic = "force-dynamic";

export default async function CustomerPortalPage(props: {
  searchParams: Promise<{ email?: string; order?: string }>;
}) {
  const search = await props.searchParams;
  const email = search.email?.trim().toLowerCase() || "";
  const orderNumber = search.order?.trim().toUpperCase() || "";

  let matchedOrders: Array<typeof orders.$inferSelect> = [];
  let matchedLicenses: Array<typeof productLicenses.$inferSelect> = [];
  let matchedSubscriptions: Array<typeof subscriptions.$inferSelect> = [];

  if (email && orderNumber) {
    const db = await getDb();
    const order = await db.query.orders.findFirst({
      where: eq(orders.orderNumber, orderNumber),
    });
    if (order && order.customerEmail.toLowerCase() === email) {
      matchedOrders = await db.query.orders.findMany({
        where: eq(orders.customerEmail, email),
        orderBy: [desc(orders.createdAt)],
        limit: 20,
      });
      if (order.customerId) {
        [matchedLicenses, matchedSubscriptions] = await Promise.all([
          db.query.productLicenses.findMany({
            where: eq(productLicenses.customerId, order.customerId),
          }),
          db.query.subscriptions.findMany({
            where: eq(subscriptions.customerId, order.customerId),
            orderBy: [desc(subscriptions.createdAt)],
          }),
        ]);
      }
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50/45 via-[#f8fafc] to-sky-50/55 px-6 py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-teal-700 hover:text-teal-900"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 via-teal-500 to-sky-600 text-xs font-bold text-white">
              P
            </span>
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
              className="sm:col-span-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:opacity-95"
            >
              Consultar mis compras
            </button>
          </form>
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
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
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
      </div>
    </div>
  );
}
