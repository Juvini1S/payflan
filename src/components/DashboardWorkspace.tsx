"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { GatewayMetadata } from "@/gateways/types";
import type { VerifiedLicenseResult } from "@/lib/platform-license";
import { formatMoney } from "@/lib/pricing";

interface StoreItem {
  id: string;
  slug: string;
  name: string;
  defaultCurrency: string;
}

interface ProductItem {
  id: string;
  slug: string;
  name: string;
  pricingModel: string;
  basePriceCents: number;
  currency: string;
  status: string;
  licenseEnabled: boolean;
}

interface OrderItem {
  id: string;
  orderNumber: string;
  customerEmail: string;
  gatewayProvider: string;
  status: string;
  totalCents: number;
  currency: string;
  proofReference: string | null;
  createdAt: string;
}

interface ConfiguredGatewayItem {
  id: string;
  provider: string;
  mode: string;
  enabled: boolean;
  displayName: string;
}

interface DomainItem {
  id: string;
  hostname: string;
  verificationToken: string;
  verifiedAt: string | null;
}

export function DashboardWorkspace(props: {
  user: { name: string; email: string };
  stores: StoreItem[];
  initialProducts: ProductItem[];
  initialOrders: OrderItem[];
  gatewayCatalog: GatewayMetadata[];
  configuredGateways: ConfiguredGatewayItem[];
  initialDomains: DomainItem[];
  initialLicense: VerifiedLicenseResult;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"orders" | "products" | "gateways" | "pro">("orders");
  const [selectedStoreId, setSelectedStoreId] = useState(props.stores[0]?.id ?? "");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  // Product form
  const [prodName, setProdName] = useState("");
  const [prodSlug, setProdSlug] = useState("");
  const [prodDescription, setProdDescription] = useState("");
  const [prodCoverUrl, setProdCoverUrl] = useState("");
  const [prodPrice, setProdPrice] = useState("99.00");
  const [prodCurrency, setProdCurrency] = useState(
    props.stores[0]?.defaultCurrency ?? "GTQ",
  );
  const [prodModel, setProdModel] = useState<"one_time" | "subscription" | "pwyw">("one_time");
  const [prodLicense, setProdLicense] = useState(true);

  // Gateway form
  const [gwProvider, setGwProvider] = useState("recurrente");
  const [gwMode, setGwMode] = useState<"sandbox" | "live">("sandbox");
  const [gwCredentials, setGwCredentials] = useState<Record<string, string>>({});
  const [gwBankJson, setGwBankJson] = useState(
    JSON.stringify(
      [
        {
          bankName: "Banco Industrial",
          accountType: "Monetaria",
          accountNumber: "000-000000-0",
          accountHolder: "Mi Empresa S.A.",
          currency: "GTQ",
        },
      ],
      null,
      2,
    ),
  );

  // Pro forms
  const [licenseToken, setLicenseToken] = useState("");
  const [newStoreName, setNewStoreName] = useState("");
  const [newStoreSlug, setNewStoreSlug] = useState("");
  const [newDomain, setNewDomain] = useState("");

  const activeGatewayMeta = props.gatewayCatalog.find((g) => g.id === gwProvider);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleApproveOrder(orderId: string) {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/orders/${orderId}/approve`, { method: "POST" });
    const data = (await res.json()) as { error?: string; licenseKey?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo aprobar la orden.");
      return;
    }
    setFeedback(
      `Orden aprobada y entregada.${data.licenseKey ? ` Licencia emitida: ${data.licenseKey}` : ""}`,
    );
    router.refresh();
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const priceCents = Math.round(Number(prodPrice) * 100);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: selectedStoreId,
        name: prodName,
        slug: prodSlug,
        description: prodDescription,
        coverUrl: prodCoverUrl || undefined,
        basePriceCents: priceCents,
        currency: prodCurrency,
        pricingModel: prodModel,
        licenseEnabled: prodLicense,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo crear el producto.");
      return;
    }
    setProdName("");
    setProdSlug("");
    setProdDescription("");
    setProdCoverUrl("");
    setFeedback("Producto creado y publicado.");
    router.refresh();
  }

  async function handleSaveGateway(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    let publicConfig: Record<string, unknown> = {};
    if (gwProvider === "manual_bank_gt") {
      try {
        publicConfig = { bankAccounts: JSON.parse(gwBankJson) };
      } catch {
        setError("El JSON de cuentas bancarias no es válido.");
        return;
      }
    }
    const res = await fetch("/api/gateways", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: selectedStoreId,
        provider: gwProvider,
        mode: gwMode,
        enabled: true,
        displayName: activeGatewayMeta?.name ?? gwProvider,
        supportedCurrencies: activeGatewayMeta?.supportedCurrencies ?? ["GTQ", "USD"],
        credentials: gwCredentials,
        publicConfig,
        webhookSecret: gwCredentials.webhookSecret || undefined,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo guardar la pasarela.");
      return;
    }
    setFeedback(`Pasarela ${activeGatewayMeta?.name} guardada y cifrada.`);
    router.refresh();
  }

  async function handleActivateLicense(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const res = await fetch("/api/platform-license", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseToken }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo activar la licencia Pro.");
      return;
    }
    setLicenseToken("");
    setFeedback("Licencia Pro activada correctamente.");
    router.refresh();
  }

  async function handleCreateStore(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const res = await fetch("/api/stores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newStoreName,
        slug: newStoreSlug,
        defaultCurrency: "GTQ",
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo crear la tienda.");
      return;
    }
    setNewStoreName("");
    setNewStoreSlug("");
    setFeedback("Nueva tienda creada.");
    router.refresh();
  }

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const res = await fetch(`/api/stores/${selectedStoreId}/domains`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hostname: newDomain }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo registrar el dominio.");
      return;
    }
    setNewDomain("");
    setFeedback("Dominio personalizado registrado. Configura el registro TXT para verificarlo.");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-lg font-bold text-teal-700">
              Payments
            </Link>
            <select
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm font-medium"
            >
              {props.stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.defaultCurrency})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              Plan: {props.initialLicense.valid ? "PRO" : "CORE"}
            </span>
            <span className="hidden text-slate-500 sm:inline">{props.user.email}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
          {(
            [
              ["orders", "Órdenes"],
              ["products", "Productos"],
              ["gateways", "Pasarelas de Pago"],
              ["pro", "Multi-tienda & Licencia Pro"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold ${
                tab === id
                  ? "bg-teal-700 text-white"
                  : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {feedback && (
          <div className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {feedback}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {tab === "orders" && (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold">Órdenes recientes</h2>
            {props.initialOrders.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                Aún no hay órdenes. Configura una pasarela y crea tu primer producto.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Orden</th>
                      <th className="py-2 pr-4">Cliente</th>
                      <th className="py-2 pr-4">Pasarela</th>
                      <th className="py-2 pr-4">Total</th>
                      <th className="py-2 pr-4">Estado</th>
                      <th className="py-2">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {props.initialOrders.map((order) => (
                      <tr key={order.id}>
                        <td className="py-3 pr-4 font-mono text-xs">{order.orderNumber}</td>
                        <td className="py-3 pr-4">{order.customerEmail}</td>
                        <td className="py-3 pr-4">{order.gatewayProvider}</td>
                        <td className="py-3 pr-4 font-semibold">
                          {formatMoney(order.totalCents, order.currency)}
                        </td>
                        <td className="py-3 pr-4">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium">
                            {order.status}
                          </span>
                          {order.proofReference && (
                            <span className="ml-2 text-xs text-slate-500">
                              Ref: {order.proofReference}
                            </span>
                          )}
                        </td>
                        <td className="py-3">
                          {order.status === "awaiting_verification" && (
                            <button
                              type="button"
                              onClick={() => void handleApproveOrder(order.id)}
                              className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              Aprobar pago
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === "products" && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleCreateProduct}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
            >
              <h2 className="text-lg font-bold">Nuevo producto</h2>
              <div>
                <label className="block text-sm font-medium">Nombre</label>
                <input
                  required
                  value={prodName}
                  onChange={(e) => {
                    setProdName(e.target.value);
                    setProdSlug(
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-+|-+$/g, ""),
                    );
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  placeholder="Licencia Pro Anual"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">Slug del checkout (/buy/slug)</label>
                <input
                  required
                  value={prodSlug}
                  onChange={(e) => setProdSlug(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono"
                  placeholder="licencia-pro-anual"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">Descripción</label>
                <textarea
                  rows={3}
                  value={prodDescription}
                  onChange={(e) => setProdDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  placeholder="Describe qué incluye tu producto (archivos, licencia, soporte...)"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">URL de imagen de portada (opcional)</label>
                <input
                  type="url"
                  value={prodCoverUrl}
                  onChange={(e) => setProdCoverUrl(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  placeholder="https://.../portada.jpg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium">Precio</label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium">Moneda</label>
                  <select
                    value={prodCurrency}
                    onChange={(e) => setProdCurrency(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="GTQ">GTQ</option>
                    <option value="USD">USD</option>
                    <option value="MXN">MXN</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium">Modelo</label>
                  <select
                    value={prodModel}
                    onChange={(e) =>
                      setProdModel(e.target.value as "one_time" | "subscription" | "pwyw")
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="one_time">Pago único</option>
                    <option value="subscription">Suscripción</option>
                    <option value="pwyw">Paga lo que quieras</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={prodLicense}
                  onChange={(e) => setProdLicense(e.target.checked)}
                />
                Generar llave de licencia automáticamente al pagarse
              </label>
              <button
                type="submit"
                className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Publicar producto
              </button>
            </form>

            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-bold">Productos publicados</h2>
              <div className="mt-4 space-y-3">
                {props.initialProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-4"
                  >
                    <div>
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-xs text-slate-500">
                        {formatMoney(p.basePriceCents, p.currency)} · {p.pricingModel}
                      </p>
                    </div>
                    <Link
                      href={`/buy/${p.slug}`}
                      className="rounded-lg border border-teal-600 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50"
                    >
                      Ver checkout →
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === "gateways" && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleSaveGateway}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
            >
              <h2 className="text-lg font-bold">Configurar pasarela</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium">Proveedor</label>
                  <select
                    value={gwProvider}
                    onChange={(e) => {
                      setGwProvider(e.target.value);
                      setGwCredentials({});
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {props.gatewayCatalog
                      .filter((g) => g.implemented)
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium">Modo</label>
                  <select
                    value={gwMode}
                    onChange={(e) => setGwMode(e.target.value as "sandbox" | "live")}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="sandbox">Sandbox / Pruebas</option>
                    <option value="live">Producción (Live)</option>
                  </select>
                </div>
              </div>

              {activeGatewayMeta?.credentialFields.map((field) => (
                <div key={field.key}>
                  <label className="block text-sm font-medium">{field.label}</label>
                  <input
                    type={field.type === "secret" ? "password" : "text"}
                    required={field.required}
                    placeholder={field.placeholder}
                    value={gwCredentials[field.key] ?? ""}
                    onChange={(e) =>
                      setGwCredentials((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              ))}

              {gwProvider === "manual_bank_gt" && (
                <div>
                  <label className="block text-sm font-medium">
                    Cuentas bancarias Guatemala (JSON)
                  </label>
                  <textarea
                    rows={8}
                    value={gwBankJson}
                    onChange={(e) => setGwBankJson(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
                  />
                </div>
              )}

              <button
                type="submit"
                className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Guardar credenciales cifradas
              </button>
            </form>

            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-bold">Pasarelas activas en esta tienda</h2>
              {props.configuredGateways.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Ninguna pasarela configurada todavía.
                </p>
              ) : (
                <div className="space-y-2">
                  {props.configuredGateways.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold">{g.displayName}</p>
                        <p className="text-xs text-slate-500">
                          {g.provider} · {g.mode}
                        </p>
                      </div>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {g.enabled ? "Activa" : "Inactiva"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "pro" && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-bold">Tu licencia Pro (Ed25519)</h2>
              <p className="text-sm text-slate-600">
                Estado actual:{" "}
                <strong className="text-slate-900">
                  {props.initialLicense.valid
                    ? `Pro activo (${props.initialLicense.holderEmail || props.initialLicense.keyPrefix})`
                    : "Plan Core (1 tienda, sin dominios custom)"}
                </strong>
              </p>
              <form onSubmit={handleActivateLicense} className="space-y-3">
                <textarea
                  rows={3}
                  required
                  value={licenseToken}
                  onChange={(e) => setLicenseToken(e.target.value)}
                  placeholder="Pega tu token PAYLIC1...."
                  className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  Activar Licencia Pro
                </button>
              </form>
            </section>

            <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
              <form onSubmit={handleCreateStore} className="space-y-3">
                <h3 className="font-bold">Multi-tienda (Pro)</h3>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    required
                    value={newStoreName}
                    onChange={(e) => setNewStoreName(e.target.value)}
                    placeholder="Nombre de nueva tienda"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    value={newStoreSlug}
                    onChange={(e) => setNewStoreSlug(e.target.value)}
                    placeholder="slug-tienda"
                    className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50"
                >
                  Crear tienda adicional
                </button>
              </form>

              <form onSubmit={handleAddDomain} className="space-y-3 border-t border-slate-200 pt-5">
                <h3 className="font-bold">Dominios personalizados (Pro)</h3>
                <div className="flex gap-2">
                  <input
                    required
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    placeholder="pagos.tuempresa.gt"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                  >
                    Agregar
                  </button>
                </div>
                {props.initialDomains.length > 0 && (
                  <ul className="space-y-2 text-xs text-slate-600">
                    {props.initialDomains.map((d) => (
                      <li
                        key={d.id}
                        className="rounded-lg bg-slate-50 px-3 py-2 font-mono"
                      >
                        {d.hostname} — {d.verifiedAt ? "Verificado" : `TXT: ${d.verificationToken}`}
                      </li>
                    ))}
                  </ul>
                )}
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
