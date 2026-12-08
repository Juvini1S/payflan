import Link from "next/link";
import { headers } from "next/headers";
import { listAllGateways } from "@/gateways/catalog";
import { requireSession } from "@/lib/auth";
import { resolveStoreForRequest } from "@/lib/store-resolver";
import { loadStorefrontData } from "@/lib/storefront.service";
import { StorefrontView } from "@/components/StorefrontView";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export const dynamic = "force-dynamic";

const REGION_LABEL: Record<string, string> = {
  guatemala: "Guatemala",
  latam: "LatAm",
  global: "Global",
};

export default async function HomePage() {
  const reqHeaders = await headers();
  let resolvedStore = null;
  try {
    resolvedStore = await resolveStoreForRequest({
      host: reqHeaders.get("host"),
    });
  } catch {
    resolvedStore = null;
  }

  if (resolvedStore) {
    const [data, auth] = await Promise.all([
      loadStorefrontData(resolvedStore),
      requireSession().catch(() => null),
    ]);
    return (
      <StorefrontView
        store={data.store}
        products={data.products}
        enabledGatewayNames={data.enabledGatewayNames}
        isOwner={Boolean(auth && auth.user.id === resolvedStore.ownerId)}
      />
    );
  }

  // Fresh install presentation page (shown before the first store is created)
  const gateways = listAllGateways();
  const activeGateways = gateways.filter((g) => g.implemented);

  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <BrandLogo size="md" />
          </Link>
          <nav className="flex items-center gap-2 text-sm font-medium sm:gap-2.5">
            <Link
              href="/portal"
              className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:text-sm"
            >
              Portal de Clientes
            </Link>
            <ThemeToggle variant="icon" />
            <Link
              href="/login"
              className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm"
            >
              Configurar tienda
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero Presentation */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-emerald-50/40 via-white to-white">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-6 lg:py-24">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>Open-Core · Self-Hosted · 100% PCI-free</span>
            </div>

            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
              Tu propia plataforma de cobros digitales, sin comisiones intermedias.
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
              Vende software, licencias, descargas y suscripciones directo desde
              tu servidor. En cuanto crees tu cuenta, esta portada se convierte
              automáticamente en tu <strong>tienda pública</strong> con tu marca.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition"
              >
                <span>Crear mi primera tienda</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/portal"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
              >
                Ver Portal de Clientes
              </Link>
            </div>
          </div>

          {/* Stats Strip */}
          <div className="mt-12 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-2xl font-extrabold tracking-tight text-slate-950 tabular-nums">
                {activeGateways.length} pasarelas
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Guatemala, LatAm y globales listas para conectar con tus propias llaves.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-2xl font-extrabold tracking-tight text-slate-950 tabular-nums">
                0% comisión extra
              </p>
              <p className="mt-1 text-xs text-slate-500">
                El dinero entra directo a tu pasarela; solo pagas la tarifa estándar de tu banco o procesador.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-2xl font-extrabold tracking-tight text-slate-950">
                AES-256 + Ed25519
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Secretos cifrados en reposo, webhooks HMAC firmados y protección CSRF + rate limiting.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Core Pillars */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-14 sm:px-6">
        <section>
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
            Todo incluido en una sola instancia
          </p>
          <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
            Diseñado para vender software y productos digitales hoy mismo
          </h2>

          <div className="mt-6 grid gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/70">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <line x1="2" y1="10" x2="22" y2="10" />
                </svg>
              </span>
              <h3 className="mt-4 text-base font-bold text-slate-900">
                Checkout multimoneda GTQ / USD
              </h3>
              <p className="mt-1.5 text-sm leading-6 text-slate-600">
                Planes mensuales, anuales, vitalicios, cupones de descuento,
                asientos extra y cambio de moneda al instante.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/70">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                </svg>
              </span>
              <h3 className="mt-4 text-base font-bold text-slate-900">
                Licencias, archivos y webhooks
              </h3>
              <p className="mt-1.5 text-sm leading-6 text-slate-600">
                API universal de activación y validación de licencias, descargas
                protegidas, recordatorios de vencimiento y alertas a Telegram.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/70">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <h3 className="mt-4 text-base font-bold text-slate-900">
                Docker, SQLite y Cloudflare R2
              </h3>
              <p className="mt-1.5 text-sm leading-6 text-slate-600">
                Despliega en un VPS con un solo comando, con respaldos
                automáticos a Telegram y almacenamiento local o en R2.
              </p>
            </div>
          </div>
        </section>

        {/* Gateways Showcase */}
        <section className="mt-16">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                Conectores integrados
              </p>
              <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-950">
                Pasarelas compatibles listas para activar
              </h2>
            </div>
            <Link
              href="/login"
              className="text-sm font-semibold text-teal-700 hover:underline"
            >
              Conectar mis pasarelas →
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeGateways.map((gw) => (
              <div
                key={gw.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-teal-300/80 hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-slate-900">{gw.name}</h3>
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                    {REGION_LABEL[gw.region] || gw.region}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  {gw.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-slate-500 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" />
            <span className="text-slate-400">·</span>
            <span>Self-hosted PCI-free commerce</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/login" className="hover:text-slate-800 hover:underline">
              Iniciar sesión
            </Link>
            <Link href="/portal" className="hover:text-slate-800 hover:underline">
              Portal de Clientes
            </Link>
            <Link href="/terms" className="hover:text-slate-800 hover:underline">
              Términos
            </Link>
            <Link href="/privacy" className="hover:text-slate-800 hover:underline">
              Privacidad
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
