import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";
import { BrandLogo } from "@/components/BrandLogo";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { AppLocale } from "@/lib/i18n";

export interface HubStoreItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  logoUrl: string | null;
  primaryColor: string;
  defaultCurrency: string;
  productCount: number;
  gatewayNames: string[];
}

export function InstanceHub(props: {
  locale?: AppLocale;
  stores: HubStoreItem[];
  hasAnyUser: boolean;
  currentUser: {
    name: string;
    email: string;
    logoUrl: string | null;
  } | null;
}) {
  const isEs = props.locale === "es";
  const hasStores = props.stores.length > 0;
  const isSingleStore = props.stores.length === 1;
  const isLoggedIn = Boolean(props.currentUser);
  const isFreshInstall = !props.hasAnyUser && !hasStores;
  const authHref = isLoggedIn
    ? "/dashboard"
    : isFreshInstall
      ? "/login?mode=register"
      : "/login";
  const userInitial = (
    props.currentUser?.name ||
    props.currentUser?.email ||
    "A"
  )
    .trim()
    .slice(0, 1)
    .toUpperCase();

  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] text-slate-900">
      {/* Clean Sticky Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3.5 sm:px-6">
          <Link href="/" className="shrink-0">
            <BrandLogo size="sm" />
          </Link>

          <nav className="flex items-center gap-2 sm:gap-2.5">
            <Link
              href="/portal"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 sm:text-sm"
            >
              {isEs ? "Portal de Clientes" : "Customer Portal"}
            </Link>
            <LanguageToggle initialLocale={props.locale} />
            <ThemeToggle variant="icon" />
            {props.currentUser ? (
              <Link
                href="/dashboard"
                title={
                  isEs
                    ? `Ir al Dashboard (${props.currentUser.email})`
                    : `Go to Dashboard (${props.currentUser.email})`
                }
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-3 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-teal-300 hover:bg-slate-50"
              >
                {props.currentUser.logoUrl ? (
                  <img
                    src={props.currentUser.logoUrl}
                    alt={props.currentUser.name}
                    className="h-7 w-7 rounded-full border border-slate-200/80 object-cover"
                  />
                ) : (
                  <span className="btn-primary inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold">
                    {userInitial}
                  </span>
                )}
                <span className="hidden max-w-[110px] truncate sm:inline">
                  {props.currentUser.name || (isEs ? "Mi cuenta" : "My account")}
                </span>
              </Link>
            ) : (
              <Link
                href={authHref}
                className="btn-primary rounded-lg px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm"
              >
                {isFreshInstall
                  ? isEs ? "Registrarse" : "Sign up"
                  : isEs ? "Iniciar sesión" : "Sign in"}
              </Link>
            )}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 py-12 sm:px-6 lg:py-16">
        {/* Compact Atmospheric Hero Card */}
        <section className="landing-hero-surface rounded-[28px] border border-slate-200/80 px-6 py-10 text-center shadow-[0_10px_34px_-22px_rgba(15,23,42,0.12)] sm:px-10 sm:py-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-white/90 px-3.5 py-1 text-xs font-semibold text-emerald-800 shadow-2xs">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span>
              {hasStores
                ? isEs
                  ? "Centro de tiendas · Pagos 100% PCI-free"
                  : "Store Hub · 100% PCI-free Payments"
                : isEs
                  ? "Instalación lista · Configuración inicial"
                  : "Ready to launch · Initial setup"}
            </span>
          </div>

          <h1 className="mx-auto mt-4 max-w-2xl text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            {hasStores
              ? isEs
                ? "Explora nuestras tiendas"
                : "Explore our stores"
              : isEs
                ? `Tu instancia de ${BRAND_NAME} está lista`
                : `Your ${BRAND_NAME} instance is ready`}
          </h1>

          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-600 sm:text-base">
            {hasStores
              ? "Elige una tienda para ver sus productos y planes disponibles, o entra al Portal de Clientes para consultar tus compras y licencias."
              : "Crea tu cuenta de administrador y tu primera tienda para comenzar a vender productos digitales, licencias y suscripciones."}
          </p>

          {!hasStores && (
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={isFreshInstall ? "/login?mode=register" : "/login"}
                className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition"
              >
                <span>Crear mi primera tienda</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/portal"
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Portal de Clientes
              </Link>
            </div>
          )}
        </section>

        {/* Active Stores Grid */}
        {hasStores && (
          <section className="mt-8">
            <div className="mb-4 flex items-center justify-between">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
                {props.stores.length === 1
                  ? "TIENDA DISPONIBLE"
                  : `TIENDAS DISPONIBLES (${props.stores.length})`}
              </p>
              {isLoggedIn && (
                <Link
                  href="/dashboard"
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Administrar en Dashboard →
                </Link>
              )}
            </div>

            <div
              className={`grid gap-5 ${
                isSingleStore
                  ? "md:grid-cols-2"
                  : "sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {props.stores.map((store) => {
                const brandColor = store.primaryColor || "#059669";
                return (
                  <Link
                    key={store.id}
                    href={`/store/${store.slug}`}
                    className="card-interactive group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_2px_8px_rgba(15,23,42,0.03)]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          {store.logoUrl ? (
                            <img
                              src={store.logoUrl}
                              alt={store.name}
                              className="h-12 w-12 shrink-0 rounded-xl border border-slate-200/80 object-cover shadow-2xs"
                            />
                          ) : (
                            <span
                              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-base font-extrabold text-white shadow-2xs"
                              style={{
                                background: `linear-gradient(135deg, ${brandColor} 0%, #18181b 100%)`,
                              }}
                            >
                              {store.name.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <div>
                            <h2 className="text-lg font-extrabold tracking-tight text-slate-950 transition group-hover:text-teal-700">
                              {store.name}
                            </h2>
                            <p className="font-mono text-[11px] text-slate-400">
                              /store/{store.slug}
                            </p>
                          </div>
                        </div>

                        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                          {store.defaultCurrency}
                        </span>
                      </div>

                      <p className="mt-4 line-clamp-2 text-sm leading-6 text-slate-600">
                        {store.description ||
                          "Tienda digital oficial con entrega inmediata de productos y licencias."}
                      </p>

                      <div className="mt-4 flex flex-wrap gap-1.5">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                          {store.productCount}{" "}
                          {store.productCount === 1 ? "producto" : "productos"}
                        </span>
                        {store.gatewayNames.slice(0, 3).map((gw) => (
                          <span
                            key={gw}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            {gw}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                      <span className="text-xs font-medium text-slate-500">
                        Entrega inmediata
                      </span>
                      <span className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition">
                        <span>Abrir tienda</span>
                        <span
                          aria-hidden="true"
                          className="transition group-hover:translate-x-0.5"
                        >
                          →
                        </span>
                      </span>
                    </div>
                  </Link>
                );
              })}

              {/* Balanced Companion Customer Portal Card when there is 1 store */}
              {isSingleStore && (
                <Link
                  href="/portal"
                  className="card-interactive group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_2px_8px_rgba(15,23,42,0.03)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/80">
                          <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                          </svg>
                        </span>
                        <div>
                          <h2 className="text-lg font-extrabold tracking-tight text-slate-950 transition group-hover:text-teal-700">
                            Portal de Clientes
                          </h2>
                          <p className="font-mono text-[11px] text-slate-400">
                            /portal
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        24/7
                      </span>
                    </div>

                    <p className="mt-4 text-sm leading-6 text-slate-600">
                      ¿Ya compraste? Consulta tu historial de órdenes pagadas,
                      descarga tus archivos, recupera tus llaves de licencia o
                      gestiona tus suscripciones.
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        Recibos
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        Licencias
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        Descargas
                      </span>
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="text-xs font-medium text-slate-500">
                      Acceso con correo + orden
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition group-hover:border-teal-300 group-hover:text-teal-700">
                      <span>Consultar compras</span>
                      <span
                        aria-hidden="true"
                        className="transition group-hover:translate-x-0.5"
                      >
                        →
                      </span>
                    </span>
                  </div>
                </Link>
              )}
            </div>

            {/* Wide Portal Banner when there are 2+ stores */}
            {!isSingleStore && (
              <Link
                href="/portal"
                className="card-interactive group mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white px-6 py-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]"
              >
                <div className="flex items-center gap-3.5">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/80">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                    </svg>
                  </span>
                  <div>
                    <p className="text-sm font-bold text-slate-950 transition group-hover:text-teal-700">
                      ¿Ya realizaste una compra?
                    </p>
                    <p className="text-xs text-slate-500">
                      Consulta tus recibos, licencias activas, descargas y
                      suscripciones en el Portal de Clientes.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition group-hover:border-teal-300 group-hover:text-teal-700">
                  <span>Ir al Portal</span>
                  <span
                    aria-hidden="true"
                    className="transition group-hover:translate-x-0.5"
                  >
                    →
                  </span>
                </span>
              </Link>
            )}
          </section>
        )}

        {/* Subtle Trust Line */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="text-teal-600">✓</span>
            Entrega digital automática
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-teal-600">✓</span>
            Pagos procesados 100% PCI-free
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-teal-600">✓</span>
            Recibos y licencias al instante
          </span>
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-5 py-5 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p>© {new Date().getFullYear()} {BRAND_NAME} · Comercio digital seguro</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/portal" className="hover:text-slate-800 hover:underline">
              Portal de Clientes
            </Link>
            <Link href="/terms" className="hover:text-slate-800 hover:underline">
              Términos
            </Link>
            <Link href="/refunds" className="hover:text-slate-800 hover:underline">
              Reembolsos
            </Link>
            <Link href="/privacy" className="hover:text-slate-800 hover:underline">
              Privacidad
            </Link>
            <Link
              href={authHref}
              className="text-slate-400 hover:text-slate-700 hover:underline"
            >
              {isLoggedIn
                ? "Dashboard"
                : isFreshInstall
                  ? "Registrarse"
                  : "Acceso comercio"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
