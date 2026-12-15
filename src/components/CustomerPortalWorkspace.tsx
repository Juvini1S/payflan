"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { PoweredByBadge } from "@/components/PoweredByBadge";
import { RecoverLicensesForm } from "@/components/RecoverLicensesForm";
import { ThemeToggle } from "@/components/ThemeToggle";
import { formatMoney } from "@/lib/pricing";
import type {
  PortalDashboardData,
  PortalStoreBranding,
} from "@/lib/portal-data.service";

type AuthMode = "order" | "otp";
type PortalTab = "orders" | "licenses" | "subscriptions";

const GATEWAY_LABELS: Record<string, string> = {
  stripe: "Stripe",
  paypal: "PayPal",
  recurrente: "Recurrente GT",
  manual_gt: "Transferencia bancaria",
  mercadopago: "Mercado Pago",
  cybersource: "VisaNet / CyberSource",
  tilopay: "Tilopay",
  pagalo: "Pagalo",
  qpaypro: "QPayPro",
  conekta: "Conekta",
  openpay: "Openpay",
  payu: "PayU LatAm",
  dlocal: "dLocal Go",
  crypto: "Cripto (NOWPayments)",
};

function formatDateEs(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-GT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function orderStatusBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case "paid":
      return {
        label: "Pagada",
        cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80",
      };
    case "awaiting_verification":
      return {
        label: "En verificación",
        cls: "bg-sky-50 text-sky-700 ring-1 ring-sky-200/80",
      };
    case "refunded":
      return {
        label: "Reembolsada",
        cls: "bg-slate-100 text-slate-600 ring-1 ring-slate-200/80",
      };
    case "partially_refunded":
      return {
        label: "Reembolso parcial",
        cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80",
      };
    default:
      return {
        label: status,
        cls: "bg-slate-100 text-slate-600 ring-1 ring-slate-200/80",
      };
  }
}

function licenseStatusBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case "active":
      return {
        label: "Activa",
        cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80",
      };
    case "expired":
      return {
        label: "Expirada",
        cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80",
      };
    case "revoked":
      return {
        label: "Revocada",
        cls: "bg-red-50 text-red-700 ring-1 ring-red-200/80",
      };
    default:
      return {
        label: status,
        cls: "bg-slate-100 text-slate-600 ring-1 ring-slate-200/80",
      };
  }
}

function subscriptionStatusBadge(status: string): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "active":
      return {
        label: "Activa",
        cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80",
      };
    case "trialing":
      return {
        label: "En prueba",
        cls: "bg-sky-50 text-sky-700 ring-1 ring-sky-200/80",
      };
    case "past_due":
      return {
        label: "Pago pendiente",
        cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80",
      };
    case "paused":
      return {
        label: "Pausada",
        cls: "bg-slate-100 text-slate-600 ring-1 ring-slate-200/80",
      };
    case "cancelled":
      return {
        label: "Cancelada",
        cls: "bg-slate-100 text-slate-600 ring-1 ring-slate-200/80",
      };
    case "expired":
      return {
        label: "Expirada",
        cls: "bg-red-50 text-red-700 ring-1 ring-red-200/80",
      };
    default:
      return {
        label: status,
        cls: "bg-slate-100 text-slate-600 ring-1 ring-slate-200/80",
      };
  }
}

export function CustomerPortalWorkspace(props: {
  initialPortal: PortalDashboardData | null;
  storeBranding: PortalStoreBranding | null;
  initialEmail?: string;
  initialOrder?: string;
  initialNotice?: string;
}) {
  const [portal, setPortal] = useState<PortalDashboardData | null>(
    props.initialPortal,
  );
  const [authMode, setAuthMode] = useState<AuthMode>("order");
  const [email, setEmail] = useState(props.initialEmail ?? "");
  const [orderNumber, setOrderNumber] = useState(props.initialOrder ?? "");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(props.initialNotice ?? "");
  const [pendingOrderUrl, setPendingOrderUrl] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState("");

  // Dashboard UI state
  const [activeTab, setActiveTab] = useState<PortalTab>("orders");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(
    null,
  );
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);
  const [confirmCancelSubId, setConfirmCancelSubId] = useState<string | null>(
    null,
  );
  const [cancellingSubId, setCancellingSubId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const activeStore = portal?.store ?? props.storeBranding;
  const backHref = activeStore ? `/store/${activeStore.slug}` : "/";

  async function handleOrderSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setInfoMessage("");
    setPendingOrderUrl(null);
    try {
      const res = await fetch("/api/portal/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          orderNumber: orderNumber.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.orderUrl) setPendingOrderUrl(data.orderUrl);
        throw new Error(data.error || "No pudimos verificar tu orden.");
      }
      setPortal(data.portal);
      setActiveTab("orders");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error al consultar tus compras.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setInfoMessage("");
    try {
      const res = await fetch("/api/portal/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo enviar el código.");
      }
      setOtpSent(true);
      setInfoMessage(data.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error enviando el código.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/portal/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          code: otpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Código inválido.");
      }
      setPortal(data.portal);
      setOtpCode("");
      setOtpSent(false);
      setActiveTab("orders");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error verificando el código.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/portal/session", { method: "DELETE" }).catch(() => null);
    setPortal(null);
    setActionBanner(null);
    setError("");
    setInfoMessage("");
  }

  async function handleCopyLicense(id: string, key: string) {
    try {
      await navigator.clipboard.writeText(key);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Fallback ignored
    }
  }

  async function handleDeactivateInstance(licenseId: string) {
    setDeactivatingId(licenseId);
    setActionBanner(null);
    try {
      const res = await fetch(`/api/portal/licenses/${licenseId}/deactivate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo liberar la instancia.");
      }
      setPortal((prev) =>
        prev
          ? {
              ...prev,
              licenses: prev.licenses.map((l) =>
                l.id === licenseId ? { ...l, activeInstance: null } : l,
              ),
            }
          : prev,
      );
      setConfirmDeactivateId(null);
      setActionBanner({
        type: "ok",
        text: "Instancia liberada. Ya puedes activar esta licencia en otro dispositivo o servidor.",
      });
    } catch (err) {
      setActionBanner({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Error liberando la instancia.",
      });
    } finally {
      setDeactivatingId(null);
    }
  }

  async function handleCancelSubscription(subscriptionId: string) {
    setCancellingSubId(subscriptionId);
    setActionBanner(null);
    try {
      const res = await fetch(
        `/api/portal/subscriptions/${subscriptionId}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo cancelar la suscripción.");
      }
      setPortal((prev) =>
        prev
          ? {
              ...prev,
              subscriptions: prev.subscriptions.map((s) =>
                s.id === subscriptionId
                  ? {
                      ...s,
                      status: "cancelled",
                      cancelledAt: new Date().toISOString(),
                    }
                  : s,
              ),
            }
          : prev,
      );
      setConfirmCancelSubId(null);
      setActionBanner({
        type: "ok",
        text: "Suscripción cancelada correctamente. No se realizarán nuevos cobros.",
      });
    } catch (err) {
      setActionBanner({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Error cancelando la suscripción.",
      });
    } finally {
      setCancellingSubId(null);
    }
  }

  const paidOrdersCount =
    portal?.orders.filter((o) => o.status === "paid").length ?? 0;
  const activeLicensesCount =
    portal?.licenses.filter((l) => l.status === "active").length ?? 0;
  const activeSubsCount =
    portal?.subscriptions.filter(
      (s) => s.status === "active" || s.status === "trialing",
    ).length ?? 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] text-slate-900">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link href={backHref} className="inline-flex items-center gap-2.5 shrink-0">
              {activeStore ? (
                <>
                  {activeStore.logoUrl ? (
                    <img
                      src={activeStore.logoUrl}
                      alt={activeStore.name}
                      className="h-8 w-8 rounded-xl border border-slate-200/80 object-cover"
                    />
                  ) : (
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-xs font-extrabold text-white"
                      style={{ backgroundColor: activeStore.primaryColor }}
                    >
                      {activeStore.name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="leading-tight">
                    <p className="truncate text-sm font-bold text-slate-950">
                      {activeStore.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Portal de Clientes
                    </p>
                  </div>
                </>
              ) : (
                <BrandLogo size="sm" />
              )}
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={backHref}
              className="hidden rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:inline-flex"
            >
              ← Volver a la tienda
            </Link>
            <ThemeToggle variant="icon" />
            {portal && (
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                Salir
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-5 py-8 sm:px-6 sm:py-10">
        {!portal ? (
          /* ===================== SIGNED-OUT ACCESS VIEW ===================== */
          <div className="mx-auto w-full max-w-xl space-y-6">
            <section className="overflow-hidden rounded-[26px] border border-slate-200/80 bg-white shadow-[0_12px_36px_-22px_rgba(15,23,42,0.14)]">
              <div className="landing-hero-surface border-b border-slate-200/80 px-6 py-7 sm:px-8">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-white/90 px-3 py-1 text-[11px] font-semibold text-emerald-800 shadow-2xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Autoservicio 24/7
                </span>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                  Portal de Clientes
                </h1>
                <p className="mt-1.5 text-sm leading-6 text-slate-600">
                  Consulta tus recibos, descarga tus archivos digitales, administra tus llaves de licencia y controla tus suscripciones.
                </p>
              </div>

              <div className="p-6 sm:p-8">
                {/* Auth Mode Switcher */}
                <div className="grid grid-cols-2 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("order");
                      setError("");
                      setInfoMessage("");
                    }}
                    className={`rounded-lg py-2 transition ${
                      authMode === "order"
                        ? "bg-white text-slate-950 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Correo + # de orden
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("otp");
                      setError("");
                      setInfoMessage("");
                    }}
                    className={`rounded-lg py-2 transition ${
                      authMode === "otp"
                        ? "bg-white text-slate-950 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Código por correo
                  </button>
                </div>

                {authMode === "order" ? (
                  <form onSubmit={handleOrderSignIn} className="mt-5 space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Correo de compra
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="tu@correo.com"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Número de orden
                      </label>
                      <input
                        type="text"
                        required
                        value={orderNumber}
                        onChange={(e) => setOrderNumber(e.target.value)}
                        placeholder="ORD-XXXXXX-XXXX"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 font-mono text-sm uppercase outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-primary w-full rounded-xl py-2.5 text-sm font-semibold transition disabled:opacity-60"
                    >
                      {loading ? "Verificando..." : "Entrar a mi portal →"}
                    </button>
                  </form>
                ) : !otpSent ? (
                  <form onSubmit={handleRequestOtp} className="mt-5 space-y-4">
                    <p className="text-xs leading-5 text-slate-500">
                      ¿No tienes a mano tu número de orden? Te enviaremos un código de 6 dígitos a tu correo para entrar de forma segura.
                    </p>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Correo de compra
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="tu@correo.com"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-primary w-full rounded-xl py-2.5 text-sm font-semibold transition disabled:opacity-60"
                    >
                      {loading
                        ? "Enviando código..."
                        : "Enviar código de 6 dígitos"}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Código de 6 dígitos enviado a {email}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required
                        value={otpCode}
                        onChange={(e) =>
                          setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="000000"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.35em] outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading || otpCode.length !== 6}
                      className="btn-primary w-full rounded-xl py-2.5 text-sm font-semibold transition disabled:opacity-60"
                    >
                      {loading ? "Verificando código..." : "Verificar y entrar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode("");
                        setError("");
                      }}
                      className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      ← Usar otro correo o reenviar
                    </button>
                  </form>
                )}

                {infoMessage && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                    {infoMessage}
                  </div>
                )}

                {error && (
                  <div className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                    <p>{error}</p>
                    {pendingOrderUrl && (
                      <Link
                        href={pendingOrderUrl}
                        className="inline-flex items-center gap-1 font-bold text-teal-800 underline"
                      >
                        Ver estado de mi comprobante →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </section>

            <RecoverLicensesForm />
          </div>
        ) : (
          /* ===================== SIGNED-IN PORTAL VIEW ===================== */
          <div className="space-y-6">
            {/* Customer Welcome & KPI Strip */}
            <section className="landing-hero-surface rounded-[26px] border border-slate-200/80 p-6 shadow-[0_8px_28px_-20px_rgba(15,23,42,0.12)] sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                    Sesión verificada
                  </p>
                  <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950">
                    Tus compras y licencias
                  </h1>
                  <p className="mt-0.5 text-sm text-slate-600">{portal.email}</p>
                </div>
                {activeStore?.supportEmail && (
                  <a
                    href={`mailto:${activeStore.supportEmail}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-teal-300 hover:text-teal-800"
                  >
                    <span>✉</span>
                    <span>Soporte: {activeStore.supportEmail}</span>
                  </a>
                )}
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3.5 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Compras confirmadas
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
                    {paidOrdersCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3.5 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Licencias activas
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
                    {activeLicensesCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3.5 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Suscripciones activas
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
                    {activeSubsCount}
                  </p>
                </div>
              </div>
            </section>

            {actionBanner && (
              <div
                className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
                  actionBanner.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {actionBanner.text}
              </div>
            )}

            {/* Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 pb-3">
              {(
                [
                  ["orders", "Órdenes y Descargas", portal.orders.length],
                  ["licenses", "Licencias", portal.licenses.length],
                  ["subscriptions", "Suscripciones", portal.subscriptions.length],
                ] as const
              ).map(([tabKey, label, count]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveTab(tabKey)}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                    activeTab === tabKey
                      ? "btn-primary"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      activeTab === tabKey
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              ))}
            </div>

            {/* TAB 1: ORDERS & DOWNLOADS */}
            {activeTab === "orders" && (
              <div className="space-y-4">
                {portal.orders.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500">
                    Aún no tienes órdenes confirmadas en esta tienda.
                  </div>
                ) : (
                  portal.orders.map((order) => {
                    const badge = orderStatusBadge(order.status);
                    const gwLabel =
                      GATEWAY_LABELS[order.gatewayProvider] ??
                      order.gatewayProvider;
                    return (
                      <article
                        key={order.id}
                        className="card-interactive rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-base font-bold text-slate-950">
                                {order.productName}
                              </h2>
                              {order.variantName && (
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                  {order.variantName}
                                </span>
                              )}
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              <span className="font-mono font-semibold text-teal-800">
                                {order.orderNumber}
                              </span>
                              {" · "}
                              {formatDateEs(order.paidAt ?? order.createdAt)}
                              {" · "}
                              {gwLabel}
                            </p>
                          </div>

                          <div className="text-right">
                            <p className="text-base font-extrabold text-slate-950 tabular-nums">
                              {formatMoney(order.totalCents, order.currency)}
                            </p>
                            <Link
                              href={`/order/${order.id}`}
                              className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                            >
                              Ver recibo / imprimir →
                            </Link>
                          </div>
                        </div>

                        {order.files.length > 0 && (
                          <div className="mt-4 border-t border-slate-100 pt-3.5">
                            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              Descargas incluidas
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {order.files.map((file) => (
                                <a
                                  key={file.id}
                                  href={file.downloadUrl}
                                  className="inline-flex items-center gap-2 rounded-xl border border-teal-200/80 bg-emerald-50/50 px-3 py-2 text-xs font-semibold text-teal-900 transition hover:bg-emerald-100/70"
                                >
                                  <span>↓</span>
                                  <span className="max-w-[220px] truncate">
                                    {file.filename}
                                  </span>
                                  <span className="text-[10px] font-medium text-teal-700">
                                    ({formatBytes(file.sizeBytes)})
                                  </span>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB 2: LICENSES */}
            {activeTab === "licenses" && (
              <div className="space-y-4">
                {portal.licenses.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500">
                    No tienes llaves de licencia emitidas en esta tienda.
                  </div>
                ) : (
                  portal.licenses.map((lic) => {
                    const badge = licenseStatusBadge(lic.status);
                    const isCopied = copiedId === lic.id;
                    const isConfirming = confirmDeactivateId === lic.id;
                    return (
                      <article
                        key={lic.id}
                        className="card-interactive rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-base font-bold text-slate-950">
                                {lic.productName}
                              </h2>
                              {lic.variantName && (
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                  {lic.variantName}
                                </span>
                              )}
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              Asientos:{" "}
                              <strong className="text-slate-700">
                                {lic.seatLimit ?? "Ilimitados"}
                              </strong>
                              {" · "}
                              Vigencia:{" "}
                              <strong className="text-slate-700">
                                {lic.expiresAt
                                  ? `Vence ${formatDateEs(lic.expiresAt)}`
                                  : "Vitalicia"}
                              </strong>
                            </p>
                          </div>
                        </div>

                        {/* License Key Copy Box */}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200/80 bg-emerald-50/50 px-4 py-3">
                          <code className="select-all break-all font-mono text-xs font-bold text-slate-900 sm:text-sm">
                            {lic.licenseKey}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyLicense(lic.id, lic.licenseKey)
                            }
                            className="shrink-0 rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-emerald-50"
                          >
                            {isCopied ? "✓ Copiada" : "Copiar clave"}
                          </button>
                        </div>

                        {/* Active Instance Management */}
                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs">
                          {lic.activeInstance ? (
                            <>
                              <div className="flex items-center gap-2.5">
                                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                <div>
                                  <p className="font-semibold text-slate-900">
                                    Activa en:{" "}
                                    <span>{lic.activeInstance.instanceName}</span>
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    Última validación:{" "}
                                    {formatDateEs(
                                      lic.activeInstance.lastValidatedAt,
                                    )}
                                  </p>
                                </div>
                              </div>

                              {isConfirming ? (
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-medium text-amber-800">
                                    ¿Liberar dispositivo?
                                  </span>
                                  <button
                                    type="button"
                                    disabled={deactivatingId === lic.id}
                                    onClick={() =>
                                      handleDeactivateInstance(lic.id)
                                    }
                                    className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                                  >
                                    {deactivatingId === lic.id
                                      ? "Liberando..."
                                      : "Confirmar"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeactivateId(null)}
                                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeactivateId(lic.id)}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
                                >
                                  Liberar instancia
                                </button>
                              )}
                            </>
                          ) : (
                            <p className="text-slate-500">
                              Sin dispositivo activo actualmente — lista para activar en tu servidor o app.
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB 3: SUBSCRIPTIONS */}
            {activeTab === "subscriptions" && (
              <div className="space-y-4">
                {portal.subscriptions.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500">
                    No tienes suscripciones activas o anteriores en esta tienda.
                  </div>
                ) : (
                  portal.subscriptions.map((sub) => {
                    const badge = subscriptionStatusBadge(sub.status);
                    const gwLabel =
                      GATEWAY_LABELS[sub.gatewayProvider] ??
                      sub.gatewayProvider;
                    const canCancel =
                      sub.status !== "cancelled" && sub.status !== "expired";
                    const isConfirming = confirmCancelSubId === sub.id;

                    return (
                      <article
                        key={sub.id}
                        className="card-interactive flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base font-bold text-slate-950">
                              {sub.productName}
                            </h2>
                            {sub.variantName && (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                {sub.variantName}
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            Pasarela: {gwLabel}
                            {sub.currentPeriodEnd && canCancel
                              ? ` · Próxima renovación: ${formatDateEs(sub.currentPeriodEnd)}`
                              : ""}
                            {sub.cancelledAt
                              ? ` · Cancelada el ${formatDateEs(sub.cancelledAt)}`
                              : ""}
                          </p>
                        </div>

                        {canCancel && (
                          <div>
                            {isConfirming ? (
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-red-700">
                                  ¿Cancelar renovación?
                                </span>
                                <button
                                  type="button"
                                  disabled={cancellingSubId === sub.id}
                                  onClick={() =>
                                    handleCancelSubscription(sub.id)
                                  }
                                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                                >
                                  {cancellingSubId === sub.id
                                    ? "Cancelando..."
                                    : "Sí, cancelar"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelSubId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmCancelSubId(sub.id)}
                                className="rounded-lg border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50"
                              >
                                Cancelar suscripción
                              </button>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Clean Footer */}
      <footer className="mt-10 border-t border-slate-200/80 bg-white/70 py-6">
        <div className="mx-auto flex max-w-4xl flex-col items-center justify-between gap-4 px-5 sm:flex-row sm:px-6">
          <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500">
            <Link href="/terms" className="hover:text-slate-900 hover:underline">
              Términos de Servicio
            </Link>
            <span>·</span>
            <Link
              href="/refunds"
              className="hover:text-slate-900 hover:underline"
            >
              Política de Reembolsos
            </Link>
            <span>·</span>
            <Link
              href="/privacy"
              className="hover:text-slate-900 hover:underline"
            >
              Privacidad
            </Link>
          </div>
          <PoweredByBadge />
        </div>
      </footer>
    </div>
  );
}
