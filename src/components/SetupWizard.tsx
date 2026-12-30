"use client";

import { useState } from "react";
import type { AppLocale } from "@/lib/i18n";

type QuickGatewayId =
  | "manual_bank_gt"
  | "recurrente"
  | "stripe"
  | "paypal"
  | "whop";

const BRAND_SWATCHES = [
  { hex: "#d97706", label: "Caramel" },
  { hex: "#059669", label: "Emerald" },
  { hex: "#0f766e", label: "Teal" },
  { hex: "#4f46e5", label: "Indigo" },
  { hex: "#e11d48", label: "Rose" },
  { hex: "#18181b", label: "Obsidian" },
];

const CURRENCY_OPTIONS = ["GTQ", "USD", "MXN", "EUR", "COP", "BRL"];

function slugifyProduct(raw: string): string {
  return (
    raw
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "mi-producto"
  );
}

export function SetupWizard(props: {
  open: boolean;
  onClose: () => void;
  locale?: AppLocale;
  demoMode?: boolean;
  appUrl: string;
  store: {
    id: string;
    name: string;
    slug: string;
    storeType?: string;
    defaultCurrency: string;
    primaryColor: string;
  };
  hasGateway: boolean;
  hasProduct: boolean;
  firstProductSlug?: string | null;
  onCompleted: () => void;
  onOpenGatewaysTab: () => void;
}) {
  const isEs = props.locale === "es";

  // Start on the first incomplete step (or step 1 if user re-opened manually)
  const initialStep = !props.hasGateway ? 1 : !props.hasProduct ? 3 : 1;
  const [step, setStep] = useState<1 | 2 | 3 | 4>(initialStep);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Step 1 — Store basics
  const [storeName, setStoreName] = useState(props.store.name);
  const [storeType, setStoreType] = useState<"digital" | "physical" | "hybrid">(
    props.store.storeType === "physical" || props.store.storeType === "hybrid"
      ? props.store.storeType
      : "digital",
  );
  const [currency, setCurrency] = useState(
    (props.store.defaultCurrency || "GTQ").toUpperCase(),
  );
  const [primaryColor, setPrimaryColor] = useState(
    props.store.primaryColor || "#0f766e",
  );

  // Step 2 — First gateway
  const [selectedGw, setSelectedGw] =
    useState<QuickGatewayId>("manual_bank_gt");
  const [gwMode, setGwMode] = useState<"live" | "sandbox">("live");
  const [bankName, setBankName] = useState("Banco Industrial");
  const [bankAccountType, setBankAccountType] = useState("Monetaria");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountHolder, setBankAccountHolder] = useState(props.store.name);
  const [gwKey1, setGwKey1] = useState("");
  const [gwKey2, setGwKey2] = useState("");
  const [gatewayConfigured, setGatewayConfigured] = useState(props.hasGateway);

  // Step 3 — First product
  const [prodName, setProdName] = useState("");
  const [prodPrice, setProdPrice] = useState(currency === "GTQ" ? "99.00" : "19.00");
  const [prodKind, setProdKind] = useState<"digital" | "license" | "physical">(
    storeType === "physical" ? "physical" : "digital",
  );
  const [prodDelivery, setProdDelivery] = useState("");
  const [prodStock, setProdStock] = useState("25");
  const [createdProductSlug, setCreatedProductSlug] = useState<string | null>(
    props.firstProductSlug ?? null,
  );

  // Copy feedback on Step 4
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!props.open) return null;

  const baseAppUrl = props.appUrl.replace(/\/+$/, "");
  const storefrontUrl = `${baseAppUrl}/store/${props.store.slug}`;
  const checkoutUrl = createdProductSlug
    ? `${baseAppUrl}/buy/${createdProductSlug}?store=${encodeURIComponent(props.store.slug)}`
    : null;

  async function handleSaveStep1(e: React.FormEvent) {
    e.preventDefault();
    if (props.demoMode) {
      setStep(2);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/stores/${props.store.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: storeName.trim(),
          storeType,
          defaultCurrency: currency,
          primaryColor,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isEs
              ? "No se pudo guardar la configuración de tu tienda."
              : "Could not save store settings."),
        );
      }
      if (storeType === "physical") {
        setProdKind("physical");
      }
      props.onCompleted();
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveStep2(e: React.FormEvent) {
    e.preventDefault();
    if (props.demoMode) {
      setStep(3);
      return;
    }
    setBusy(true);
    setError("");
    try {
      let payload: Record<string, unknown>;
      if (selectedGw === "manual_bank_gt") {
        if (!bankName.trim() || !bankAccountNumber.trim() || !bankAccountHolder.trim()) {
          throw new Error(
            isEs
              ? "Completa banco, número de cuenta y titular."
              : "Please enter bank name, account number, and holder name.",
          );
        }
        payload = {
          storeId: props.store.id,
          provider: "manual_bank_gt",
          mode: "live",
          enabled: true,
          displayName: isEs ? "Transferencia Bancaria" : "Bank Transfer",
          supportedCurrencies: Array.from(new Set([currency, "GTQ", "USD"])),
          credentials: {},
          publicConfig: {
            bankAccounts: [
              {
                bankName: bankName.trim(),
                accountType: bankAccountType.trim() || "Monetaria",
                accountNumber: bankAccountNumber.trim(),
                accountHolder: bankAccountHolder.trim(),
                currency,
              },
            ],
            instructions: isEs
              ? "Coloca tu número de orden en la referencia y sube tu comprobante para aprobación rápida."
              : "Include your order number as reference and upload your transfer receipt for quick approval.",
          },
        };
      } else if (selectedGw === "recurrente") {
        if (!gwKey1.trim()) {
          throw new Error(
            isEs ? "Ingresa tu Secret Key de Recurrente." : "Enter your Recurrente Secret Key.",
          );
        }
        payload = {
          storeId: props.store.id,
          provider: "recurrente",
          mode: gwMode,
          enabled: true,
          displayName: "Recurrente",
          supportedCurrencies: ["GTQ", "USD"],
          credentials: { secretKey: gwKey1.trim() },
          publicConfig: {},
          ...(gwKey2.trim() ? { webhookSecret: gwKey2.trim() } : {}),
        };
      } else if (selectedGw === "stripe") {
        if (!gwKey1.trim()) {
          throw new Error(
            isEs ? "Ingresa tu Secret Key de Stripe." : "Enter your Stripe Secret Key.",
          );
        }
        payload = {
          storeId: props.store.id,
          provider: "stripe",
          mode: gwMode,
          enabled: true,
          displayName: "Stripe",
          supportedCurrencies: Array.from(new Set([currency, "USD", "EUR"])),
          credentials: { secretKey: gwKey1.trim() },
          publicConfig: {},
          ...(gwKey2.trim() ? { webhookSecret: gwKey2.trim() } : {}),
        };
      } else if (selectedGw === "paypal") {
        if (!gwKey1.trim() || !gwKey2.trim()) {
          throw new Error(
            isEs
              ? "Ingresa el Client ID y Client Secret de PayPal."
              : "Enter your PayPal Client ID and Client Secret.",
          );
        }
        payload = {
          storeId: props.store.id,
          provider: "paypal",
          mode: gwMode,
          enabled: true,
          displayName: "PayPal",
          supportedCurrencies: ["USD", "EUR", "MXN", "CAD", "GBP", "BRL"],
          credentials: {
            clientId: gwKey1.trim(),
            clientSecret: gwKey2.trim(),
          },
          publicConfig: {},
        };
      } else {
        if (!gwKey1.trim() || !gwKey2.trim()) {
          throw new Error(
            isEs
              ? "Ingresa tu Whop API Key y Company ID (biz_...)."
              : "Enter your Whop API Key and Company ID (biz_...).",
          );
        }
        payload = {
          storeId: props.store.id,
          provider: "whop",
          mode: gwMode,
          enabled: true,
          displayName: "Whop",
          supportedCurrencies: ["USD", "EUR", "GBP", "MXN", "COP", "BRL"],
          credentials: {
            apiKey: gwKey1.trim(),
            companyId: gwKey2.trim(),
          },
          publicConfig: {},
        };
      }

      const res = await fetch("/api/gateways", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isEs
              ? "No se pudo guardar la pasarela."
              : "Could not save gateway configuration."),
        );
      }
      setGatewayConfigured(true);
      props.onCompleted();
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveStep3(e: React.FormEvent) {
    e.preventDefault();
    if (props.demoMode) {
      setStep(4);
      return;
    }
    if (prodName.trim().length < 2) {
      setError(
        isEs
          ? "Escribe un nombre de al menos 2 caracteres."
          : "Enter a product name of at least 2 characters.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const slug = `${slugifyProduct(prodName)}-${Math.random().toString(36).slice(2, 5)}`;
      const priceCents = Math.max(0, Math.round(Number(prodPrice || 0) * 100));
      const isPhysical = prodKind === "physical";
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: props.store.id,
          name: prodName.trim(),
          slug,
          description: isEs
            ? "Entrega inmediata y pago seguro PCI-free."
            : "Instant delivery with PCI-free secure checkout.",
          status: "published",
          pricingModel: "one_time",
          basePriceCents: priceCents,
          currency,
          deliveryType: isPhysical
            ? "physical"
            : prodKind === "license"
              ? "license"
              : "mixed",
          deliveryContent: prodDelivery.trim(),
          stockQuantity:
            isPhysical && prodStock.trim() !== ""
              ? Math.max(0, Math.floor(Number(prodStock)))
              : null,
          shippingCents: 0,
          licenseEnabled: prodKind === "license",
          licensePrefix:
            storeName
              .replace(/[^a-zA-Z0-9]/g, "")
              .toUpperCase()
              .slice(0, 4) || "PAY",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        product?: { slug?: string };
      };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isEs
              ? "No se pudo publicar el producto."
              : "Could not publish product."),
        );
      }
      setCreatedProductSlug(data.product?.slug || slug);
      props.onCompleted();
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  function copyLink(key: string, value: string) {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  const stepsMeta = [
    { num: 1 as const, label: isEs ? "Tienda" : "Store" },
    { num: 2 as const, label: isEs ? "Pasarela" : "Payments" },
    { num: 3 as const, label: isEs ? "Producto" : "Product" },
    { num: 4 as const, label: isEs ? "Listo" : "Launch" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200/80 bg-white shadow-2xl dark:border-white/15 dark:bg-zinc-950">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-6 py-5 dark:border-white/10">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              ⚡ {isEs ? "Configuración rápida en 2 minutos" : "2-minute quick setup"}
            </p>
            <h2 className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900 dark:text-zinc-100">
              {step === 1 &&
                (isEs ? "1. Personaliza tu tienda" : "1. Customize your store")}
              {step === 2 &&
                (isEs
                  ? "2. Conecta tu primer método de pago"
                  : "2. Connect your first payment gateway")}
              {step === 3 &&
                (isEs
                  ? "3. Publica tu primer producto"
                  : "3. Publish your first product")}
              {step === 4 &&
                (isEs
                  ? "¡Tu tienda ya está lista para cobrar!"
                  : "Your store is ready to take payments!")}
            </h2>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            aria-label={isEs ? "Cerrar" : "Close"}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-zinc-800"
          >
            ✕
          </button>
        </div>

        {/* Step Pills */}
        <div className="grid grid-cols-4 gap-2 border-b border-slate-100 bg-slate-50/70 px-6 py-3 dark:border-white/5 dark:bg-zinc-900/50">
          {stepsMeta.map((s) => {
            const active = step === s.num;
            const done = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  setError("");
                  setStep(s.num);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : done
                      ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "text-slate-500 hover:bg-white hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800"
                }`}
              >
                <span className="text-[11px]">{done ? "✓" : s.num}</span>
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6">
          {props.demoMode && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
              {isEs
                ? "Modo Demo: puedes recorrer los 4 pasos libremente; guardar cambios está deshabilitado en la demo pública."
                : "Demo Mode: feel free to step through all 4 stages; saving changes is disabled in the public demo."}
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* STEP 1 — STORE */}
          {step === 1 && (
            <form onSubmit={handleSaveStep1} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {isEs ? "Nombre de tu tienda o marca" : "Store or brand name"}
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {isEs ? "¿Qué vas a vender?" : "What are you selling?"}
                </label>
                <div className="mt-2 grid grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: "digital",
                        icon: "💻",
                        title: isEs ? "Digital" : "Digital",
                        desc: isEs
                          ? "Software, cursos, ebooks, links"
                          : "Software, courses, files, keys",
                      },
                      {
                        id: "physical",
                        icon: "📦",
                        title: isEs ? "Físico" : "Physical",
                        desc: isEs
                          ? "Ropa, envíos, stock, carrito"
                          : "Goods, shipping, stock, cart",
                      },
                      {
                        id: "hybrid",
                        icon: "✨",
                        title: isEs ? "Híbrido" : "Hybrid",
                        desc: isEs
                          ? "Digital + físico en una tienda"
                          : "Both digital & physical",
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStoreType(opt.id)}
                      className={`rounded-2xl border p-3 text-left transition ${
                        storeType === opt.id
                          ? "border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 dark:bg-emerald-950/30"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <span className="text-lg">{opt.icon}</span>
                      <p className="mt-1 text-xs font-bold text-slate-900 dark:text-zinc-100">
                        {opt.title}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
                        {opt.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {isEs ? "Moneda principal" : "Default currency"}
                  </label>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {CURRENCY_OPTIONS.map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => setCurrency(cur)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                          currency === cur
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        {cur}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {isEs ? "Color de marca" : "Brand accent color"}
                  </label>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {BRAND_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() => setPrimaryColor(sw.hex)}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          primaryColor.toLowerCase() === sw.hex
                            ? "scale-110 border-slate-900 ring-2 ring-emerald-400/50 dark:border-white"
                            : "border-white shadow-xs"
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  {isEs ? "Omitir este paso" : "Skip this step"}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary rounded-xl px-5 py-2.5 text-xs font-bold text-white transition disabled:opacity-60"
                >
                  {busy
                    ? isEs ? "Guardando..." : "Saving..."
                    : isEs ? "Guardar y continuar →" : "Save & continue →"}
                </button>
              </div>
            </form>
          )}

          {/* STEP 2 — FIRST PAYMENT GATEWAY */}
          {step === 2 && (
            <form onSubmit={handleSaveStep2} className="space-y-4">
              {gatewayConfigured && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                  <span>
                    ✓{" "}
                    {isEs
                      ? "Ya tienes una pasarela activa. Puedes agregar otra o avanzar al producto."
                      : "You already have an active gateway. Add another or jump to step 3."}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                  >
                    {isEs ? "Ir al paso 3 →" : "Go to step 3 →"}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {(
                  [
                    {
                      id: "manual_bank_gt",
                      icon: "🏦",
                      label: isEs ? "Banco / QR" : "Bank / QR",
                      tag: "0% fee",
                    },
                    { id: "recurrente", icon: "🇬🇹", label: "Recurrente", tag: "GTQ/USD" },
                    { id: "stripe", icon: "💳", label: "Stripe", tag: "Global" },
                    { id: "paypal", icon: "🌐", label: "PayPal", tag: "Global" },
                    { id: "whop", icon: "⚡", label: "Whop", tag: "Cards" },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSelectedGw(g.id);
                      setGwKey1("");
                      setGwKey2("");
                      setError("");
                    }}
                    className={`rounded-xl border p-2.5 text-center transition ${
                      selectedGw === g.id
                        ? "border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 dark:bg-emerald-950/30"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <span className="text-base">{g.icon}</span>
                    <p className="mt-1 text-xs font-bold text-slate-900 dark:text-zinc-100">
                      {g.label}
                    </p>
                    <p className="text-[10px] text-slate-500">{g.tag}</p>
                  </button>
                ))}
              </div>

              {selectedGw === "manual_bank_gt" ? (
                <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-zinc-900/50">
                  <p className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                    {isEs
                      ? "Cuenta bancaria que verán tus compradores (aprobación con boleta en 1 clic):"
                      : "Bank account shown to buyers (1-click receipt approval):"}
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder={isEs ? "Banco (ej. Banco Industrial)" : "Bank name"}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      value={bankAccountType}
                      onChange={(e) => setBankAccountType(e.target.value)}
                      placeholder={isEs ? "Tipo (Monetaria / Ahorro)" : "Account type"}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      required
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder={isEs ? "Número de cuenta *" : "Account number *"}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                    />
                    <input
                      required
                      value={bankAccountHolder}
                      onChange={(e) => setBankAccountHolder(e.target.value)}
                      placeholder={isEs ? "Nombre del titular *" : "Account holder *"}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-zinc-900/50">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                      {isEs
                        ? "Credenciales cifradas AES-256-GCM en tu servidor:"
                        : "Encrypted with AES-256-GCM on your server:"}
                    </p>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setGwMode("live")}
                        className={`rounded-md px-2 py-0.5 ${
                          gwMode === "live"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-600"
                        }`}
                      >
                        Live
                      </button>
                      <button
                        type="button"
                        onClick={() => setGwMode("sandbox")}
                        className={`rounded-md px-2 py-0.5 ${
                          gwMode === "sandbox"
                            ? "bg-amber-500 text-white"
                            : "text-slate-600"
                        }`}
                      >
                        Sandbox
                      </button>
                    </div>
                  </div>
                  <input
                    required
                    type="password"
                    value={gwKey1}
                    onChange={(e) => setGwKey1(e.target.value)}
                    placeholder={
                      selectedGw === "paypal"
                        ? "PayPal Client ID *"
                        : selectedGw === "whop"
                          ? "Whop API Key (apik_...) *"
                          : selectedGw === "recurrente"
                            ? "Recurrente Secret Key (sk_...) *"
                            : "Stripe Secret Key (sk_...) *"
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                  <input
                    type={selectedGw === "whop" ? "text" : "password"}
                    required={selectedGw === "paypal" || selectedGw === "whop"}
                    value={gwKey2}
                    onChange={(e) => setGwKey2(e.target.value)}
                    placeholder={
                      selectedGw === "paypal"
                        ? "PayPal Client Secret *"
                        : selectedGw === "whop"
                          ? "Whop Company ID (biz_...) *"
                          : isEs
                            ? "Webhook Signing Secret (opcional)"
                            : "Webhook Signing Secret (optional)"
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    {isEs ? "Saltar por ahora" : "Skip for now"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      props.onClose();
                      props.onOpenGatewaysTab();
                    }}
                    className="text-xs font-semibold text-teal-700 hover:underline"
                  >
                    {isEs ? "Ver las 15 pasarelas →" : "Browse all 15 gateways →"}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary rounded-xl px-5 py-2.5 text-xs font-bold text-white transition disabled:opacity-60"
                >
                  {busy
                    ? isEs ? "Conectando..." : "Connecting..."
                    : isEs ? "Conectar y continuar →" : "Connect & continue →"}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3 — FIRST PRODUCT */}
          {step === 3 && (
            <form onSubmit={handleSaveStep3} className="space-y-4">
              {props.hasProduct && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                  <span>
                    ✓{" "}
                    {isEs
                      ? "Ya tienes productos creados. Puedes crear uno más o pasar al resumen final."
                      : "You already have products published. Create another or jump to launch."}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                  >
                    {isEs ? "Finalizar →" : "Finish →"}
                  </button>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {isEs ? "Nombre del producto" : "Product name"}
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder={
                      isEs
                        ? "Ej. Guía Notion Pro / Playera Oversize"
                        : "e.g. Starter Kit / Hoodie / Pro License"
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {isEs ? `Precio (${currency})` : `Price (${currency})`}
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {isEs ? "Tipo de entrega" : "Delivery type"}
                </label>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: "digital",
                        icon: "📎",
                        label: isEs ? "Digital / Link" : "Digital / Link",
                      },
                      {
                        id: "license",
                        icon: "🔑",
                        label: isEs ? "Licencia 3D" : "3D License Key",
                      },
                      {
                        id: "physical",
                        icon: "📦",
                        label: isEs ? "Físico / Envío" : "Physical / Ship",
                      },
                    ] as const
                  ).map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setProdKind(k.id)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        prodKind === k.id
                          ? "border-emerald-500 bg-emerald-50/70 text-emerald-900 ring-2 ring-emerald-500/20"
                          : "border-slate-200 text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      {k.icon} {k.label}
                    </button>
                  ))}
                </div>
              </div>

              {prodKind === "physical" ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {isEs
                      ? "Inventario inicial (vacío = ilimitado)"
                      : "Initial stock (blank = unlimited)"}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={prodStock}
                    onChange={(e) => setProdStock(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    {isEs
                      ? "Mensaje o enlace de entrega post-compra (opcional)"
                      : "Post-purchase delivery link or note (optional)"}
                  </label>
                  <textarea
                    rows={2}
                    value={prodDelivery}
                    onChange={(e) => setProdDelivery(e.target.value)}
                    placeholder={
                      isEs
                        ? "Ej. Descarga aquí: https://drive.google.com/... (también podrás subir archivos en Productos)"
                        : "e.g. Access link: https://... (you can also upload files anytime under Products)"
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs"
                  />
                </div>
              )}

              <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  {isEs ? "Saltar por ahora" : "Skip for now"}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary rounded-xl px-5 py-2.5 text-xs font-bold text-white transition disabled:opacity-60"
                >
                  {busy
                    ? isEs ? "Publicando..." : "Publishing..."
                    : isEs ? "Publicar producto →" : "Publish product →"}
                </button>
              </div>
            </form>
          )}

          {/* STEP 4 — READY TO SELL */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 to-teal-50/50 p-5 text-center dark:border-emerald-500/30 dark:from-emerald-950/30 dark:to-zinc-900">
                <p className="text-3xl">🍮🎉</p>
                <h3 className="mt-2 text-base font-extrabold text-slate-900 dark:text-zinc-100">
                  {isEs
                    ? "¡Listo! Ya puedes compartir tu enlace de pago"
                    : "All set! Share your checkout link right away"}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                  {isEs
                    ? "0% comisión de plataforma · Los fondos llegan directo a tu pasarela."
                    : "0% platform fee · Funds settle directly into your payment gateway."}
                </p>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {isEs ? "Enlace de tu tienda pública" : "Your public storefront"}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <code className="truncate text-xs font-semibold text-slate-800 dark:text-zinc-200">
                      {storefrontUrl}
                    </code>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyLink("store", storefrontUrl)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {copiedKey === "store"
                          ? isEs ? "¡Copiado!" : "Copied!"
                          : isEs ? "Copiar" : "Copy"}
                      </button>
                      <a
                        href={storefrontUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-700"
                      >
                        {isEs ? "Abrir ↗" : "Open ↗"}
                      </a>
                    </div>
                  </div>
                </div>

                {checkoutUrl && (
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      {isEs
                        ? "Link directo a tu primer checkout (ideal para bio / WhatsApp)"
                        : "Direct checkout link (great for bio / WhatsApp)"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <code className="truncate text-xs font-semibold text-slate-800 dark:text-zinc-200">
                        {checkoutUrl}
                      </code>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyLink("checkout", checkoutUrl)}
                          className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                        >
                          {copiedKey === "checkout"
                            ? isEs ? "¡Copiado!" : "Copied!"
                            : isEs ? "Copiar" : "Copy"}
                        </button>
                        <a
                          href={checkoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          {isEs ? "Probar ↗" : "Preview ↗"}
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 text-xs text-amber-900">
                  ⚡{" "}
                  {isEs
                    ? "Tip pro: cuando agregues un segundo producto, activa un Order Bump en 1 clic desde Productos → Editar para aumentar tu ticket promedio."
                    : "Pro tip: once you add a second product, attach a 1-click Order Bump under Products → Edit to boost your average order value."}
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    props.onCompleted();
                    props.onClose();
                  }}
                  className="btn-primary rounded-xl px-6 py-2.5 text-xs font-bold text-white"
                >
                  {isEs ? "Ir al Dashboard" : "Go to Dashboard"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
