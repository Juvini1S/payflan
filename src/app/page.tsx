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
                Self-Hosted Gateway &amp; Digital Commerce Engine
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
              className="rounded-lg bg-teal-700 px-4 py-2 text-white hover:bg-teal-800"
            >
              Configurar mi tienda
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-14">
        <section className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm md:p-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
            14 Pasarelas PCI-free · Docker &amp; Cloudflare · Guatemala, LatAm &amp; Global
          </div>
          <h1 className="mt-4 max-w-3xl text-3xl font-extrabold tracking-tight text-slate-900 md:text-5xl">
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
              className="rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Crear mi primera tienda →
            </Link>
          </div>
        </section>

        <section className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {activeGateways.map((gw) => (
            <div
              key={gw.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900">{gw.name}</h3>
                <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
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
