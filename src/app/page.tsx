import Link from "next/link";
import { headers } from "next/headers";
import { listAllGateways } from "@/gateways/catalog";
import { resolveStoreForRequest } from "@/lib/store-resolver";
import { loadStorefrontData } from "@/lib/storefront.service";
import { StorefrontView } from "@/components/StorefrontView";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const reqHeaders = await headers();
  let resolvedStore = null;
  try {
    resolvedStore = await resolveStoreForRequest({
      host: reqHeaders.get("host"),
    });
  } catch {
    // Fallback to onboarding screen if DB is not initialized yet
    resolvedStore = null;
  }

  if (resolvedStore) {
    const data = await loadStorefrontData(resolvedStore);
    return (
      <StorefrontView
        store={data.store}
        products={data.products}
        enabledGatewayNames={data.enabledGatewayNames}
      />
    );
  }

  // Fresh install onboarding screen (before the first store is created)
  const gateways = listAllGateways();
  const activeGateways = gateways.filter((g) => g.implemented);

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50/40 via-[#f8fafc] to-sky-50/50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 via-teal-500 to-sky-600 text-sm font-bold text-white shadow-xs">
              P
            </span>
            <div>
              <p className="text-base font-bold tracking-tight text-slate-900">Payments</p>
              <p className="text-xs text-slate-500">
                Self-Hosted Gateway &amp; Digital Commerce Engine
              </p>
            </div>
          </div>
          <nav className="flex items-center gap-3 text-sm font-medium">
            <Link
              href="/portal"
              className="rounded-xl px-3.5 py-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              Portal Cliente
            </Link>
            <Link
              href="/login"
              className="rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 px-4 py-2 font-semibold text-white shadow-xs transition hover:opacity-95"
            >
              Configurar mi tienda
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-14">
        <section className="rounded-3xl border border-slate-200/80 bg-white p-8 shadow-[0_8px_30px_rgba(15,23,42,0.04)] md:p-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-50 to-sky-50 px-3.5 py-1 text-xs font-semibold text-teal-800 ring-1 ring-teal-200/70">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            14 Pasarelas PCI-free · Docker &amp; Cloudflare · Guatemala, LatAm &amp; Global
          </div>
          <h1 className="mt-5 max-w-3xl text-3xl font-extrabold tracking-tight text-slate-900 md:text-5xl">
            Crea tu primera tienda y empieza a cobrar directo sin comisiones intermedias.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">
            En cuanto crees tu cuenta y primera tienda, esta página principal se convertirá
            automáticamente en tu <strong>Storefront público</strong> con tu marca, catálogo,
            buscador y checkout embebido PCI-free.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
            >
              Crear mi primera tienda →
            </Link>
          </div>
        </section>

        <section className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {activeGateways.map((gw) => (
            <div
              key={gw.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-teal-300/80 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900">{gw.name}</h3>
                <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                  Activo
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{gw.description}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
