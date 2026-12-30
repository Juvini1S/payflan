"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/pricing";
import { PoweredByBadge } from "./PoweredByBadge";
import { StorefrontCartDrawer, type CartItemEntry } from "./StorefrontCartDrawer";
import { LanguageToggle } from "./LanguageToggle";
import { ThemeToggle } from "./ThemeToggle";
import { WhatsAppIcon } from "./WhatsAppIcon";
import { localizeBilingualText, type AppLocale } from "@/lib/i18n";
import {
  buildStorefrontWhatsAppMessage,
  buildWhatsAppUrl,
} from "@/lib/whatsapp";

export interface StorefrontStore {
  id: string;
  slug: string;
  name: string;
  storeType?: string;
  description: string;
  logoUrl: string | null;
  primaryColor: string;
  defaultCurrency: string;
  supportEmail: string | null;
  whatsappNumber?: string | null;
  whatsappGreeting?: string | null;
  freeShippingThresholdCents?: number | null;
  reviewStats?: { average: number; count: number } | null;
}

export interface StorefrontGateway {
  provider: string;
  displayName: string;
  mode: string;
  feePercent?: number;
  feeFixedCents?: number;
}

export interface StorefrontProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  coverUrl: string | null;
  deliveryType?: string;
  stockQuantity?: number | null;
  shippingCents?: number;
  pricingModel: string;
  billingInterval: string | null;
  basePriceCents: number;
  compareAtPriceCents?: number | null;
  currency: string;
  licenseEnabled: boolean;
  fileCount: number;
  variantCount: number;
  minVariantPriceCents: number | null;
  reviewStats?: { average: number; count: number } | null;
}

export function StorefrontView(props: {
  locale?: AppLocale;
  store: StorefrontStore;
  products: StorefrontProduct[];
  enabledGatewayNames: string[];
  enabledGateways?: StorefrontGateway[];
  explicitStoreSlug?: string;
  isOwner?: boolean;
  hidePoweredBy?: boolean;
}) {
  const isEs = props.locale === "es";
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [sortBy, setSortBy] = useState<
    "newest" | "price_asc" | "price_desc" | "top_rated"
  >("newest");
  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartItemEntry[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const cartStorageKey = `payflan_cart_${props.store.id}`;

  // Hydrate persisted cart from localStorage and sync with live product prices/stock
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(cartStorageKey);
      if (raw) {
        const saved = JSON.parse(raw) as Array<{
          productId?: string;
          quantity?: number;
        }>;
        if (Array.isArray(saved)) {
          const prodMap = new Map(props.products.map((p) => [p.id, p]));
          const restored: CartItemEntry[] = [];
          for (const entry of saved) {
            if (!entry.productId || !entry.quantity || entry.quantity < 1) continue;
            const live = prodMap.get(entry.productId);
            if (!live || live.pricingModel !== "one_time" || live.variantCount > 0) {
              continue;
            }
            const maxQty =
              live.deliveryType === "physical" &&
              live.stockQuantity !== null &&
              live.stockQuantity !== undefined
                ? Math.max(0, live.stockQuantity)
                : 50;
            if (maxQty <= 0) continue;
            restored.push({
              product: {
                id: live.id,
                name: live.name,
                coverUrl: live.coverUrl,
                deliveryType: live.deliveryType || "mixed",
                stockQuantity: live.stockQuantity,
                shippingCents: live.shippingCents,
                basePriceCents: live.basePriceCents,
                currency: live.currency,
              },
              quantity: Math.min(maxQty, Math.floor(entry.quantity)),
            });
          }
          if (restored.length > 0) setCartItems(restored);
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      setCartHydrated(true);
    }
  }, [cartStorageKey, props.products]);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      if (cartItems.length === 0) {
        window.localStorage.removeItem(cartStorageKey);
      } else {
        window.localStorage.setItem(
          cartStorageKey,
          JSON.stringify(
            cartItems.map((i) => ({
              productId: i.product.id,
              quantity: i.quantity,
            })),
          ),
        );
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems, cartHydrated, cartStorageKey]);

  const storefrontWhatsAppUrl = buildWhatsAppUrl(
    props.store.whatsappNumber,
    buildStorefrontWhatsAppMessage(
      props.store.name,
      props.store.whatsappGreeting,
      props.locale ?? "es",
    ),
  );

  const cartEligibleCount = props.products.filter(
    (p) => p.pricingModel === "one_time" && p.variantCount === 0,
  ).length;
  const supportsCart =
    props.store.storeType === "physical" ||
    props.store.storeType === "hybrid" ||
    props.products.some((p) => p.deliveryType === "physical") ||
    cartEligibleCount >= 2;
  const totalCartUnits = cartItems.reduce((s, i) => s + i.quantity, 0);

  function addToCart(product: StorefrontProduct) {
    setCartItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      const maxQty =
        product.deliveryType === "physical" &&
        product.stockQuantity !== null &&
        product.stockQuantity !== undefined
          ? Math.max(0, product.stockQuantity)
          : 50;
      if (maxQty === 0) return prev;
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id
            ? { ...i, quantity: Math.min(maxQty, i.quantity + 1) }
            : i,
        );
      }
      return [
        ...prev,
        {
          product: {
            id: product.id,
            name: product.name,
            coverUrl: product.coverUrl,
            deliveryType: product.deliveryType || "mixed",
            stockQuantity: product.stockQuantity,
            shippingCents: product.shippingCents,
            basePriceCents: product.basePriceCents,
            currency: product.currency,
          },
          quantity: 1,
        },
      ];
    });
    setCartOpen(true);
  }

  function updateCartQty(productId: string, delta: number) {
    setCartItems((prev) =>
      prev
        .map((i) =>
          i.product.id === productId
            ? { ...i, quantity: i.quantity + delta }
            : i,
        )
        .filter((i) => i.quantity > 0),
    );
  }

  const brandColor = props.store.primaryColor || "#059669";

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of props.products) {
      const cat = (p.category || "general").trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [props.products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = props.products.filter((p) => {
      if (
        selectedCategory !== "all" &&
        (p.category || "general").toLowerCase() !==
          selectedCategory.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q)
      );
    });
    if (sortBy === "newest") return list;
    const effectivePrice = (p: StorefrontProduct) =>
      p.minVariantPriceCents !== null
        ? Math.min(p.basePriceCents, p.minVariantPriceCents)
        : p.basePriceCents;
    return [...list].sort((a, b) => {
      if (sortBy === "price_asc") return effectivePrice(a) - effectivePrice(b);
      if (sortBy === "price_desc") return effectivePrice(b) - effectivePrice(a);
      if (sortBy === "top_rated") {
        const ra = a.reviewStats?.average ?? 0;
        const rb = b.reviewStats?.average ?? 0;
        if (rb !== ra) return rb - ra;
        return (b.reviewStats?.count ?? 0) - (a.reviewStats?.count ?? 0);
      }
      return 0;
    });
  }, [props.products, search, selectedCategory, sortBy]);

  const storeQuery = props.explicitStoreSlug
    ? `?store=${encodeURIComponent(props.explicitStoreSlug)}`
    : "";

  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5 sm:px-6">
          <Link
            href={
              props.explicitStoreSlug
                ? `/store/${props.explicitStoreSlug}`
                : "/"
            }
            className="flex items-center gap-3"
          >
            {props.store.logoUrl ? (
              <img
                src={props.store.logoUrl}
                alt={props.store.name}
                className="h-9 w-9 rounded-xl border border-slate-200/80 object-cover shadow-xs"
              />
            ) : (
              <span
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-sm font-extrabold text-white shadow-xs"
                style={{
                  background: `linear-gradient(135deg, ${brandColor} 0%, #18181b 100%)`,
                }}
              >
                {props.store.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="leading-tight">
              <span className="block text-base font-extrabold tracking-tight text-slate-900">
                {props.store.name}
              </span>
              <span className="hidden text-[11px] font-medium text-slate-400 sm:block">
                {isEs ? "Tienda oficial" : "Official store"}
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-2.5">
            {supportsCart && (
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50/40 hover:text-emerald-800 sm:text-sm"
              >
                <span>🛒</span>
                <span>{isEs ? "Carrito" : "Cart"}</span>
                {totalCartUnits > 0 && (
                  <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                    {totalCartUnits}
                  </span>
                )}
              </button>
            )}
            <Link
              href="/portal"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 sm:text-sm"
            >
              {isEs ? "Mis compras" : "My Orders"}
            </Link>
            {props.isOwner && (
              <Link
                href={`/dashboard?store=${encodeURIComponent(props.store.id)}`}
                className="btn-primary rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm"
              >
                Dashboard
              </Link>
            )}
            <LanguageToggle initialLocale={props.locale} />
            <ThemeToggle variant="icon" />
          </nav>
        </div>
      </header>

      {/* Store Hero Presentation */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-emerald-50/40 via-white to-white">
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-6 lg:py-16">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>
                  {props.store.storeType === "physical"
                    ? isEs
                      ? "Tienda oficial · Envíos a domicilio"
                      : "Official store · Doorstep shipping"
                    : props.store.storeType === "hybrid"
                      ? isEs
                        ? "Tienda oficial · Digital y Envíos"
                        : "Official store · Digital & Shipping"
                      : isEs
                        ? "Tienda oficial · Entrega digital inmediata"
                        : "Official store · Instant digital delivery"}
                </span>
              </div>

              <div className="mt-5 flex items-center gap-4">
                {props.store.logoUrl && (
                  <img
                    src={props.store.logoUrl}
                    alt={props.store.name}
                    className="hidden h-14 w-14 shrink-0 rounded-2xl border border-slate-200/80 object-cover shadow-sm sm:block"
                  />
                )}
                <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
                  {props.store.name}
                </h1>
              </div>

              {props.store.description ? (
                <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
                  {localizeBilingualText(props.store.description, props.locale)}
                </p>
              ) : (
                <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">
                  {isEs
                    ? "Explora nuestros planes y productos con entrega automática y pagos 100% procesados por pasarelas certificadas."
                    : "Explore our products and plans with instant delivery and 100% PCI-free certified gateways."}
                </p>
              )}

              {/* Trust Highlights */}
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-500">
                {props.store.reviewStats && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200/80 tabular-nums">
                    ★ {props.store.reviewStats.average.toFixed(1)} ·{" "}
                    {props.store.reviewStats.count}{" "}
                    {isEs ? "reseñas verificadas" : "verified reviews"}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-teal-600">✓</span>
                  {isEs
                    ? "Activación y entrega al instante"
                    : "Instant delivery & activation"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-teal-600">✓</span>
                  {isEs
                    ? "Checkout seguro PCI-free"
                    : "PCI-free secure checkout"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-teal-600">✓</span>
                  {isEs
                    ? "Portal de compras y licencias 24/7"
                    : "24/7 Customer Portal & receipts"}
                </span>
              </div>
            </div>

            {props.enabledGatewayNames.length > 0 && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:max-w-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {isEs ? "Métodos de pago aceptados" : "Accepted payment methods"}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {props.enabledGatewayNames.map((name) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Catalog Controls + Product Grid */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-6 lg:py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedCategory === "all"
                  ? "btn-primary"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {isEs ? "Todos" : "All"} ({props.products.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                  selectedCategory === cat
                    ? "btn-primary"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search & Sort */}
          {props.products.length > 0 && (
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-64">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isEs ? "Buscar productos..." : "Search products..."}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-sm"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label={isEs ? "Limpiar búsqueda" : "Clear search"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-xs text-slate-400 hover:text-slate-700"
                  >
                    ✕
                  </button>
                )}
              </div>
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | "newest"
                      | "price_asc"
                      | "price_desc"
                      | "top_rated",
                  )
                }
                aria-label={isEs ? "Ordenar por" : "Sort by"}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="newest">
                  {isEs ? "Más recientes" : "Newest"}
                </option>
                <option value="price_asc">
                  {isEs ? "Menor precio" : "Price: Low to High"}
                </option>
                <option value="price_desc">
                  {isEs ? "Mayor precio" : "Price: High to Low"}
                </option>
                <option value="top_rated">
                  {isEs ? "Mejor calificados" : "Top rated"}
                </option>
              </select>
            </div>
          )}
        </div>

        {filteredProducts.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-slate-200/80 bg-white p-12 text-center shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <p className="text-base font-bold text-slate-800">
              {props.products.length === 0
                ? isEs
                  ? "Esta tienda todavía no tiene productos publicados."
                  : "This store doesn't have any published products yet."
                : isEs
                  ? "No se encontraron productos con ese filtro."
                  : "No products matched your filter."}
            </p>
            {props.products.length === 0 && props.isOwner && (
              <Link
                href={`/dashboard?store=${encodeURIComponent(props.store.id)}`}
                className="btn-primary mt-4 inline-flex rounded-xl px-4 py-2.5 text-sm font-semibold transition"
              >
                {isEs
                  ? "Crear mi primer producto en el Dashboard"
                  : "Create your first product in the Dashboard"}
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => {
              const displayCents =
                product.minVariantPriceCents !== null
                  ? Math.min(product.basePriceCents, product.minVariantPriceCents)
                  : product.basePriceCents;
              const billingSuffix =
                product.pricingModel === "subscription"
                  ? product.billingInterval === "year"
                    ? isEs ? "/año" : "/yr"
                    : isEs ? "/mes" : "/mo"
                  : "";

              return (
                <Link
                  key={product.id}
                  href={`/buy/${product.slug}${storeQuery}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition duration-200 hover:-translate-y-0.5 hover:border-teal-300/80 hover:shadow-lg"
                >
                  {/* Card Cover */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    {product.coverUrl ? (
                      <img
                        src={product.coverUrl}
                        alt={product.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div
                        className="flex h-full w-full flex-col justify-between p-5 text-white"
                        style={{
                          background: `linear-gradient(135deg, ${brandColor} 0%, #18181b 100%)`,
                        }}
                      >
                        <span className="w-fit rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize backdrop-blur-xs">
                          {product.category || "digital"}
                        </span>
                        <p className="line-clamp-2 text-lg font-bold tracking-tight">
                          {product.name}
                        </p>
                      </div>
                    )}
                    {product.pricingModel === "subscription" && (
                      <span className="absolute right-3 top-3 rounded-full bg-zinc-900/80 px-2.5 py-1 text-[11px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-xs">
                        {isEs ? "Suscripción" : "Subscription"}
                      </span>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-bold tracking-tight text-slate-950 transition group-hover:text-teal-700">
                        {product.name}
                      </h2>
                      {product.reviewStats && (
                        <span className="shrink-0 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700 tabular-nums">
                          ★ {product.reviewStats.average.toFixed(1)} ({product.reviewStats.count})
                        </span>
                      )}
                    </div>

                    <p className="mt-2 line-clamp-2 flex-1 text-sm leading-6 text-slate-600">
                      {localizeBilingualText(product.description, props.locale) ||
                        (isEs
                          ? "Producto digital con entrega inmediata y pago seguro."
                          : "Instant digital delivery with secure checkout.")}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {product.licenseEnabled && (
                        <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                          {isEs ? "Licencia incluida" : "License included"}
                        </span>
                      )}
                      {product.fileCount > 0 && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {product.fileCount}{" "}
                          {product.fileCount === 1
                            ? isEs ? "descarga" : "download"
                            : isEs ? "descargas" : "downloads"}
                        </span>
                      )}
                      {product.variantCount > 0 && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {product.variantCount}{" "}
                          {isEs ? "planes" : "plans"}
                        </span>
                      )}
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                      <div className="tabular-nums">
                        {product.variantCount > 0 && (
                          <p className="text-[11px] font-medium text-slate-400">
                            {isEs ? "Desde" : "From"}
                          </p>
                        )}
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <p className="text-lg font-extrabold text-slate-950">
                            {displayCents === 0
                              ? isEs ? "Gratis" : "Free"
                              : formatMoney(displayCents, product.currency)}
                            {billingSuffix && (
                              <span className="ml-0.5 text-xs font-medium text-slate-500">
                                {billingSuffix}
                              </span>
                            )}
                          </p>
                          {product.compareAtPriceCents &&
                            product.compareAtPriceCents > displayCents &&
                            displayCents > 0 && (
                              <>
                                <span className="text-xs text-slate-400 line-through">
                                  {formatMoney(
                                    product.compareAtPriceCents,
                                    product.currency,
                                  )}
                                </span>
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                  -
                                  {Math.round(
                                    ((product.compareAtPriceCents -
                                      displayCents) /
                                      product.compareAtPriceCents) *
                                      100,
                                  )}
                                  %
                                </span>
                              </>
                            )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {supportsCart &&
                          product.pricingModel === "one_time" &&
                          product.variantCount === 0 && (
                            <button
                              type="button"
                              disabled={
                                product.deliveryType === "physical" &&
                                product.stockQuantity !== null &&
                                product.stockQuantity !== undefined &&
                                product.stockQuantity <= 0
                              }
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                addToCart(product);
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-40"
                            >
                              {product.deliveryType === "physical" &&
                              product.stockQuantity !== null &&
                              product.stockQuantity !== undefined &&
                              product.stockQuantity <= 0
                                ? isEs ? "Agotado" : "Sold out"
                                : isEs ? "+ Carrito" : "+ Cart"}
                            </button>
                          )}
                        <span className="btn-primary rounded-lg px-3.5 py-2 text-xs font-semibold transition">
                          {isEs ? "Ver producto →" : "View product →"}
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-slate-500 sm:flex-row sm:px-6">
          <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-start">
            <p>
              © {new Date().getFullYear()} {props.store.name}.{" "}
              {isEs
                ? "Pagos procesados de forma segura (PCI-free)."
                : "Secure PCI-free checkout."}
            </p>
            {!props.hidePoweredBy && <PoweredByBadge />}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {storefrontWhatsAppUrl && (
              <a
                href={storefrontWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800 hover:underline dark:text-emerald-400"
              >
                <WhatsAppIcon className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            )}
            {props.store.supportEmail && (
              <a
                href={`mailto:${props.store.supportEmail}`}
                className="hover:text-slate-800 hover:underline"
              >
                {isEs ? "Soporte:" : "Support:"} {props.store.supportEmail}
              </a>
            )}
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
              href={props.isOwner ? "/dashboard" : "/login"}
              className="text-slate-400 hover:text-slate-700 hover:underline"
            >
              {props.isOwner
                ? "Dashboard"
                : isEs ? "Acceso comercio" : "Merchant login"}
            </Link>
          </div>
        </div>
      </footer>

      {supportsCart && (
        <StorefrontCartDrawer
          locale={props.locale}
          open={cartOpen}
          onClose={() => setCartOpen(false)}
          storeId={props.store.id}
          storeName={props.store.name}
          defaultCurrency={props.store.defaultCurrency}
          whatsappNumber={props.store.whatsappNumber}
          freeShippingThresholdCents={props.store.freeShippingThresholdCents}
          items={cartItems}
          gateways={props.enabledGateways ?? []}
          onUpdateQty={updateCartQty}
          onRemoveItem={(id) =>
            setCartItems((prev) => prev.filter((i) => i.product.id !== id))
          }
          onClearCart={() => setCartItems([])}
        />
      )}

      {storefrontWhatsAppUrl && !cartOpen && (
        <a
          href={storefrontWhatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={isEs ? "Consultar por WhatsApp" : "Chat on WhatsApp"}
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-xs font-bold text-white shadow-[0_8px_24px_rgba(37,211,102,0.35)] transition hover:scale-[1.03] hover:bg-[#1fb858]"
        >
          <WhatsAppIcon className="h-4 w-4" />
          <span className="hidden sm:inline">
            {isEs ? "¿Dudas? WhatsApp" : "Chat on WhatsApp"}
          </span>
        </a>
      )}
    </div>
  );
}
