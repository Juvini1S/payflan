"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/pricing";
import { ThemeToggle } from "./ThemeToggle";

export interface StorefrontStore {
  id: string;
  slug: string;
  name: string;
  description: string;
  logoUrl: string | null;
  primaryColor: string;
  defaultCurrency: string;
  supportEmail: string | null;
}

export interface StorefrontProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  coverUrl: string | null;
  pricingModel: string;
  billingInterval: string | null;
  basePriceCents: number;
  currency: string;
  licenseEnabled: boolean;
  fileCount: number;
  variantCount: number;
  minVariantPriceCents: number | null;
}

export function StorefrontView(props: {
  store: StorefrontStore;
  products: StorefrontProduct[];
  enabledGatewayNames: string[];
  explicitStoreSlug?: string;
}) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");

  const brandColor = props.store.primaryColor || "#0f766e";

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
    return props.products.filter((p) => {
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
  }, [props.products, search, selectedCategory]);

  const storeQuery = props.explicitStoreSlug
    ? `?store=${encodeURIComponent(props.explicitStoreSlug)}`
    : "";

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-6">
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
                  background: `linear-gradient(135deg, ${brandColor}, #0284c7)`,
                }}
              >
                {props.store.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="text-base font-bold tracking-tight text-slate-900">
              {props.store.name}
            </span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/portal"
              className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-teal-50/70 hover:text-teal-900 sm:text-sm"
            >
              Mis compras
            </Link>
            <a
              href="/dashboard"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50/40 hover:text-teal-900 sm:text-sm"
            >
              Admin
            </a>
            <ThemeToggle variant="icon" />
          </nav>
        </div>
      </header>

      {/* Store Hero */}
      <section className="border-b border-slate-200/80 bg-gradient-to-br from-emerald-50/60 via-white to-sky-50/65">
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-6 lg:py-16">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/90 px-3.5 py-1 text-xs font-semibold text-teal-800 shadow-2xs ring-1 ring-teal-200/80">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>Tienda oficial · Entrega digital inmediata</span>
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              {props.store.name}
            </h1>
            {props.store.description && (
              <p className="mt-3 text-base leading-7 text-slate-600 sm:text-lg">
                {props.store.description}
              </p>
            )}
          </div>

          {props.enabledGatewayNames.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">
                Métodos de pago aceptados:
              </span>
              {props.enabledGatewayNames.map((name) => (
                <span
                  key={name}
                  className="rounded-full border border-teal-200/60 bg-white/90 px-2.5 py-1 font-medium text-slate-700"
                >
                  {name}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Catalog Controls + Product Grid */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Category Pills */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedCategory === "all"
                  ? "text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
              style={
                selectedCategory === "all"
                  ? { backgroundColor: brandColor }
                  : undefined
              }
            >
              Todos ({props.products.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                  selectedCategory === cat
                    ? "text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
                style={
                  selectedCategory === cat
                    ? { backgroundColor: brandColor }
                    : undefined
                }
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search */}
          {props.products.length > 0 && (
            <div className="w-full sm:w-64">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar productos..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-slate-400"
              />
            </div>
          )}
        </div>

        {filteredProducts.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <p className="text-base font-semibold text-slate-800">
              {props.products.length === 0
                ? "Esta tienda todavía no tiene productos publicados."
                : "No se encontraron productos con ese filtro."}
            </p>
            {props.products.length === 0 && (
              <Link
                href="/dashboard"
                className="mt-4 inline-flex rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
                style={{ backgroundColor: brandColor }}
              >
                Crear mi primer producto en el Dashboard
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
                    ? "/año"
                    : "/mes"
                  : "";

              return (
                <Link
                  key={product.id}
                  href={`/buy/${product.slug}${storeQuery}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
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
                          background: `linear-gradient(135deg, ${brandColor} 0%, #0284c7 100%)`,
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
                      <span className="absolute right-3 top-3 rounded-full bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                        Suscripción
                      </span>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-950 group-hover:text-teal-700">
                        {product.name}
                      </h2>
                    </div>

                    <p className="mt-2 line-clamp-2 flex-1 text-sm leading-6 text-slate-600">
                      {product.description ||
                        "Producto digital con entrega inmediata y pago seguro."}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {product.licenseEnabled && (
                        <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                          Licencia incluida
                        </span>
                      )}
                      {product.fileCount > 0 && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {product.fileCount} descarga(s)
                        </span>
                      )}
                      {product.variantCount > 0 && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {product.variantCount} planes
                        </span>
                      )}
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                      <div>
                        {product.variantCount > 0 && (
                          <p className="text-[11px] font-medium text-slate-400">
                            Desde
                          </p>
                        )}
                        <p className="text-lg font-extrabold text-slate-950">
                          {displayCents === 0
                            ? "Gratis"
                            : formatMoney(displayCents, product.currency)}
                          {billingSuffix && (
                            <span className="ml-0.5 text-xs font-medium text-slate-500">
                              {billingSuffix}
                            </span>
                          )}
                        </p>
                      </div>
                      <span
                        className="rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition group-hover:opacity-90"
                        style={{ backgroundColor: brandColor }}
                      >
                        Ver producto →
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p>
            © {new Date().getFullYear()} {props.store.name}. Pagos procesados de forma segura (PCI-free).
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {props.store.supportEmail && (
              <a
                href={`mailto:${props.store.supportEmail}`}
                className="hover:text-slate-800 hover:underline"
              >
                Soporte: {props.store.supportEmail}
              </a>
            )}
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
          </div>
        </div>
      </footer>
    </div>
  );
}
