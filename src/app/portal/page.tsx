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
    <div className="min-h-screen bg-slate-50 px-6 py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link href="/" className="text-sm font-semibold text-teal-700">
          ← Volver a la tienda
        </Link>

        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">Portal de Clientes</h1>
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
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              name="order"
              required
              defaultValue={orderNumber}
              placeholder="ORD-..."
              className="rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm uppercase"
            />
            <button
              type="submit"
              className="sm:col-span-2 rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Consultar mis compras
            </button>
          </form>
        </div>

        {matchedOrders.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-bold text-slate-900">Tus órdenes y descargas</h2>
            <div className="mt-3 space-y-2">
              {matchedOrders.map((o) => (
                <Link
                  key={o.id}
                  href={`/order/${o.id}`}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm hover:bg-slate-50"
                >
                  <span className="font-mono text-xs">{o.orderNumber}</span>
                  <span className="font-semibold">
                    {formatMoney(o.totalCents, o.currency)}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs">
                    {o.status}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {matchedLicenses.length > 0 && (
          <div className="rounded-2xl border border-teal-200 bg-white p-6 shadow-sm">
            <h2 className="font-bold text-slate-900">Tus licencias</h2>
            <div className="mt-3 space-y-2">
              {matchedLicenses.map((lic) => (
                <div
                  key={lic.id}
                  className="flex items-center justify-between rounded-xl bg-teal-50 px-4 py-3 text-sm"
                >
                  <span className="select-all font-mono font-bold text-teal-950">
                    {lic.licenseKey}
                  </span>
                  <span className="text-xs text-teal-800">
                    Asientos: {lic.seatLimit ?? "Ilimitados"} · {lic.status}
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
