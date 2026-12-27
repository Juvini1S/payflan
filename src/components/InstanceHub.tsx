import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";
import { BrandLogo } from "@/components/BrandLogo";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { localizeBilingualText, type AppLocale } from "@/lib/i18n";
import { formatMoney } from "@/lib/pricing";

export interface HubReviewStats {
  average: number;
  count: number;
}

export interface HubStoreItem {
  id: string;
  slug: string;
  name: string;
  storeType?: string;
  description: string;
  logoUrl: string | null;
  primaryColor: string;
  defaultCurrency: string;
  productCount: number;
  gatewayNames: string[];
  reviewStats?: HubReviewStats | null;
}

export interface HubFeaturedProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  coverUrl: string | null;
  basePriceCents: number;
  compareAtPriceCents?: number | null;
  minVariantPriceCents: number | null;
  currency: string;
  pricingModel: string;
  billingInterval: string | null;
  deliveryType: string;
  licenseEnabled: boolean;
  storeSlug: string;
  storeName: string;
  storeColor: string;
  reviewStats?: HubReviewStats | null;
}

function getStoreTypeLabel(storeType: string | undefined, isEs: boolean): string {
  if (storeType === "physical") {
    return isEs ? "Tienda física · Envíos" : "Physical store · Shipping";
  }
  if (storeType === "hybrid") {
    return isEs ? "Digital y envíos" : "Digital & shipping";
  }
  return isEs ? "Tienda digital" : "Digital store";
}

export function InstanceHub(props: {
  locale?: AppLocale;
  stores: HubStoreItem[];
  featuredProducts?: HubFeaturedProduct[];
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
  const featured = props.featuredProducts ?? [];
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
              ? isEs
                ? "Elige una tienda o producto para comprar con entrega inmediata, o entra al Portal de Clientes para consultar tus compras y licencias."
                : "Pick a store or product for instant checkout and delivery, or open the Customer Portal to manage your orders and licenses."
              : isEs
                ? "Crea tu cuenta de administrador y tu primera tienda para comenzar a vender productos digitales, físicos, licencias y suscripciones."
                : "Create your admin account and first store to start selling digital or physical products, license keys, and subscriptions."}
          </p>

          {!hasStores && (
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={isFreshInstall ? "/login?mode=register" : "/login"}
                className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition"
              >
                <span>
                  {isEs ? "Crear mi primera tienda" : "Create my first store"}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/portal"
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                {isEs ? "Portal de Clientes" : "Customer Portal"}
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
                  ? isEs ? "TIENDA DISPONIBLE" : "AVAILABLE STORE"
                  : isEs
                    ? `TIENDAS DISPONIBLES (${props.stores.length})`
                    : `AVAILABLE STORES (${props.stores.length})`}
              </p>
              {isLoggedIn && (
                <Link
                  href="/dashboard"
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  {isEs
                    ? "Administrar en Dashboard →"
                    : "Manage in Dashboard →"}
                </Link>
              )}
            </div>

            <div
              className={`grid gap-5 ${
                props.stores.length <= 2
                  ? "md:grid-cols-2"
                  : "sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {props.stores.map((store) => {
                const brandColor = store.primaryColor || "#059669";
                const desc = localizeBilingualText(
                  store.description,
                  props.locale,
                );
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
                            <p className="text-[11px] font-medium text-slate-500">
                              {getStoreTypeLabel(store.storeType, isEs)}
                              {store.reviewStats && (
                                <span className="ml-2 font-semibold text-amber-600 tabular-nums">
                                  ★ {store.reviewStats.average.toFixed(1)} (
                                  {store.reviewStats.count})
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                          {store.defaultCurrency}
                        </span>
                      </div>

                      <p className="mt-4 line-clamp-2 text-sm leading-6 text-slate-600">
                        {desc ||
                          (isEs
                            ? "Tienda oficial con entrega inmediata y pago seguro PCI-free."
                            : "Official store with instant delivery and PCI-free checkout.")}
                      </p>

                      <div className="mt-4 flex flex-wrap gap-1.5">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                          {store.productCount}{" "}
                          {store.productCount === 1
                            ? isEs ? "producto" : "product"
                            : isEs ? "productos" : "products"}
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
                        {store.storeType === "physical"
                          ? isEs ? "Envío seguro" : "Tracked shipping"
                          : isEs ? "Entrega inmediata" : "Instant delivery"}
                      </span>
                      <span className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition">
                        <span>{isEs ? "Abrir tienda" : "Open store"}</span>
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
                            {isEs ? "Portal de Clientes" : "Customer Portal"}
                          </h2>
                          <p className="text-[11px] font-medium text-slate-500">
                            {isEs
                              ? "Compras, recibos y licencias"
                              : "Orders, receipts & licenses"}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        24/7
                      </span>
                    </div>

                    <p className="mt-4 text-sm leading-6 text-slate-600">
                      {isEs
                        ? "¿Ya compraste? Consulta tu historial de órdenes pagadas, descarga tus recibos PDF y archivos, recupera tus llaves de licencia o gestiona tus suscripciones."
                        : "Already purchased? View paid orders, download PDF receipts and files, recover license keys, or manage active subscriptions."}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        {isEs ? "Recibos PDF" : "PDF Receipts"}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        {isEs ? "Licencias" : "Licenses"}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        {isEs ? "Descargas" : "Downloads"}
                      </span>
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="text-xs font-medium text-slate-500">
                      {isEs
                        ? "Acceso con correo + orden u OTP"
                        : "Sign in with email + order or OTP"}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition group-hover:border-teal-300 group-hover:text-teal-700">
                      <span>
                        {isEs ? "Consultar compras" : "View purchases"}
                      </span>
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

            {/* Featured Products Direct-Buy Showcase */}
            {featured.length > 0 && (
              <div className="mt-9">
                <div className="mb-4 flex items-center justify-between">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
                    {isEs ? "PRODUCTOS DESTACADOS" : "FEATURED PRODUCTS"}
                  </p>
                  <span className="text-xs text-slate-500">
                    {isEs
                      ? "Compra directa en 1 clic"
                      : "Direct 1-click checkout"}
                  </span>
                </div>

                <div
                  className={`grid gap-4 ${
                    featured.length === 1
                      ? "md:grid-cols-1 max-w-xl"
                      : featured.length === 2
                        ? "sm:grid-cols-2"
                        : "sm:grid-cols-2 lg:grid-cols-3"
                  }`}
                >
                  {featured.map((prod) => {
                    const displayCents =
                      prod.minVariantPriceCents !== null
                        ? Math.min(prod.basePriceCents, prod.minVariantPriceCents)
                        : prod.basePriceCents;
                    const billingSuffix =
                      prod.pricingModel === "subscription"
                        ? prod.billingInterval === "year"
                          ? isEs ? "/año" : "/yr"
                          : isEs ? "/mes" : "/mo"
                        : "";
                    return (
                      <Link
                        key={prod.id}
                        href={`/buy/${prod.slug}?store=${encodeURIComponent(prod.storeSlug)}`}
                        className="card-interactive group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_8px_rgba(15,23,42,0.03)]"
                      >
                        {prod.coverUrl ? (
                          <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100">
                            <img
                              src={prod.coverUrl}
                              alt={prod.name}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                            />
                          </div>
                        ) : (
                          <div
                            className="flex items-center justify-between px-4 py-3 text-xs font-semibold text-white"
                            style={{
                              background: `linear-gradient(135deg, ${prod.storeColor} 0%, #18181b 100%)`,
                            }}
                          >
                            <span className="truncate">{prod.storeName}</span>
                            {prod.licenseEnabled && (
                              <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px]">
                                {isEs ? "Licencia" : "License"}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-1 flex-col p-4">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="truncate font-medium">
                              {prod.storeName}
                            </span>
                            {prod.reviewStats && (
                              <span className="shrink-0 font-semibold text-amber-600 tabular-nums">
                                ★ {prod.reviewStats.average.toFixed(1)} (
                                {prod.reviewStats.count})
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1 text-sm font-extrabold tracking-tight text-slate-950 transition group-hover:text-teal-700">
                            {prod.name}
                          </h3>
                          {prod.description && (
                            <p className="mt-1 line-clamp-2 flex-1 text-xs leading-5 text-slate-600">
                              {localizeBilingualText(
                                prod.description,
                                props.locale,
                              )}
                            </p>
                          )}
                          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                            <div className="tabular-nums">
                              {prod.minVariantPriceCents !== null && (
                                <span className="block text-[10px] text-slate-400">
                                  {isEs ? "Desde" : "From"}
                                </span>
                              )}
                              <div className="flex flex-wrap items-baseline gap-1.5">
                                <span className="text-sm font-extrabold text-slate-950">
                                  {displayCents === 0
                                    ? isEs ? "Gratis" : "Free"
                                    : formatMoney(displayCents, prod.currency)}
                                  {billingSuffix && (
                                    <span className="ml-0.5 text-[11px] font-medium text-slate-500">
                                      {billingSuffix}
                                    </span>
                                  )}
                                </span>
                                {prod.compareAtPriceCents &&
                                  prod.compareAtPriceCents > displayCents &&
                                  displayCents > 0 && (
                                    <span className="text-[11px] text-slate-400 line-through">
                                      {formatMoney(
                                        prod.compareAtPriceCents,
                                        prod.currency,
                                      )}
                                    </span>
                                  )}
                              </div>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 transition group-hover:border-teal-300 group-hover:bg-teal-50/50 group-hover:text-teal-700">
                              {isEs ? "Comprar →" : "Buy →"}
                            </span>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Wide Portal Banner when there are 2+ stores */}
            {!isSingleStore && (
              <Link
                href="/portal"
                className="card-interactive group mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white px-6 py-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]"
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
                      {isEs
                        ? "¿Ya realizaste una compra?"
                        : "Already made a purchase?"}
                    </p>
                    <p className="text-xs text-slate-500">
                      {isEs
                        ? "Descarga tus recibos PDF, archivos, licencias activas y gestiona tus suscripciones en el Portal de Clientes."
                        : "Download PDF receipts and files, view active licenses, or manage subscriptions in the Customer Portal."}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition group-hover:border-teal-300 group-hover:text-teal-700">
                  <span>{isEs ? "Ir al Portal" : "Open Portal"}</span>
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
            {isEs ? "Entrega automática al instante" : "Automatic instant delivery"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-teal-600">✓</span>
            {isEs
              ? "Pagos procesados 100% PCI-free"
              : "100% PCI-free checkout"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-teal-600">✓</span>
            {isEs
              ? "Recibos PDF y licencias al instante"
              : "Instant PDF receipts & licenses"}
          </span>
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-5 py-5 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p>
            © {new Date().getFullYear()} {BRAND_NAME} ·{" "}
            {isEs ? "Comercio digital seguro" : "Secure digital commerce"}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/portal" className="hover:text-slate-800 hover:underline">
              {isEs ? "Portal de Clientes" : "Customer Portal"}
            </Link>
            <Link href="/terms" className="hover:text-slate-800 hover:underline">
              {isEs ? "Términos" : "Terms"}
            </Link>
            <Link href="/refunds" className="hover:text-slate-800 hover:underline">
              {isEs ? "Reembolsos" : "Refunds"}
            </Link>
            <Link href="/privacy" className="hover:text-slate-800 hover:underline">
              {isEs ? "Privacidad" : "Privacy"}
            </Link>
            <Link
              href={authHref}
              className="text-slate-400 hover:text-slate-700 hover:underline"
            >
              {isLoggedIn
                ? "Dashboard"
                : isFreshInstall
                  ? isEs ? "Registrarse" : "Sign up"
                  : isEs ? "Acceso comercio" : "Merchant login"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
