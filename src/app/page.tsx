import Link from "next/link";
import { listAllGateways } from "@/gateways/catalog";

export default function HomePage() {
  const gateways = listAllGateways();
  const activeGateways = gateways.filter((g) => g.implemented);
  const upcomingGateways = gateways.filter((g) => !g.implemented);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-sm font-bold text-white">
              P
            </span>
            <div>
              <p className="text-base font-bold tracking-tight">Payments</p>
              <p className="text-xs text-slate-500">
                Self-Hosted Gateway & Digital Commerce Engine
              </p>
            </div>
          </div>
          <nav className="flex items-center gap-3 text-sm font-medium">
            <Link
              href="/portal"
              className="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              Portal Cliente
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
            >
              Iniciar sesión
            </Link>
            <Link
              href="/dashboard"
              className="rounded-lg bg-teal-700 px-4 py-2 text-white hover:bg-teal-800"
            >
              Dashboard
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-14">
        <section className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm md:p-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
            100% Código Propio · Cloudflare Workers + D1 + R2 · Guatemala & Global
          </div>
          <h1 className="mt-4 max-w-3xl text-3xl font-extrabold tracking-tight text-slate-900 md:text-5xl">
            Conecta tus pasarelas de pago, vende productos digitales y cobra directo sin comisiones intermedias.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">
            Arquitectura modular diseñada desde cero para Guatemala, Latinoamérica y el mundo:
            Stripe, PayPal, Recurrente, Transferencias Bancarias locales con aprobación en 1 clic,
            variantes, suscripciones, cupones, licencias de software, webhooks firmados y
            multi-tienda con dominios personalizados.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Configurar mi primera tienda
            </Link>
            <Link
              href="/dashboard"
              className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Abrir panel de administración
            </Link>
          </div>
        </section>

        <section className="mt-12 space-y-6">
          <div>
            <h2 className="text-xl font-bold">Pasarelas de Pago Modulares</h2>
            <p className="mt-1 text-sm text-slate-600">
              Todas las pasarelas comparten la misma interfaz de adaptador (checkout, webhooks, reembolsos y fulfillment).
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {activeGateways.map((gw) => (
              <div
                key={gw.id}
                className="rounded-2xl border border-teal-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{gw.name}</h3>
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    Activo · Oleada {gw.wave}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{gw.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {gw.supportedCurrencies.map((cur) => (
                    <span
                      key={cur}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                    >
                      {cur}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {upcomingGateways.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                Próximas pasarelas
              </h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {upcomingGateways.map((gw) => (
                  <div
                    key={gw.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-800">
                        {gw.name}
                      </span>
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                        Oleada {gw.wave}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {gw.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="mt-12 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold">Core (Incluido)</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>• Productos digitales, variantes, suscripciones y Pay-What-You-Want</li>
              <li>• Entrega de archivos (Cloudflare R2) y llaves de licencia con asientos</li>
              <li>• Cupones de descuento (% o monto fijo) y venta de asientos extra</li>
              <li>• Portal de clientes, API v1 con scopes y Webhooks salientes HMAC-SHA256</li>
              <li>• Pasarelas globales, Guatemala (Recurrente + Bancos/QR) y LatAm</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-6">
            <h2 className="text-lg font-bold text-teal-950">
              Pro (Licenciamiento propio Ed25519)
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-teal-900/80">
              <li>• Multi-tienda con aislamiento total por tienda y pasarelas independientes</li>
              <li>• Dominios personalizados con resolución automática por Host y verificación DNS</li>
              <li>• Validación criptográfica Ed25519 offline + servidor de licencias opcional</li>
              <li>• CLI incluido para emitir llaves firmadas para tus clientes self-hosted</li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
