"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { LanguageToggle } from "@/components/LanguageToggle";
import { LicensePassCard3D } from "@/components/LicensePassCard3D";
import { PoweredByBadge } from "@/components/PoweredByBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { AppLocale } from "@/lib/i18n";
import { splitTextWithUrls } from "@/lib/linkify";
import { formatMoney } from "@/lib/pricing";
import type {
  PortalDashboardData,
  PortalOrderItem,
  PortalStoreBranding,
} from "@/lib/portal-data.service";

type AuthMode = "order" | "otp" | "recover";
type PortalSection = "home" | "purchases" | "licenses" | "subscriptions" | "account";

const GATEWAY_LABELS: Record<string, string> = {
  stripe: "Stripe",
  paypal: "PayPal",
  whop: "Whop",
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

function NavIcon({ name }: { name: PortalSection }) {
  switch (name) {
    case "home":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
        </svg>
      );
    case "purchases":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </svg>
      );
    case "licenses":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
        </svg>
      );
    case "subscriptions":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 16h5v5" />
        </svg>
      );
    case "account":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M20 21a8 8 0 0 0-16 0" />
        </svg>
      );
  }
}

export function CustomerPortalWorkspace(props: {
  locale?: AppLocale;
  demoMode?: boolean;
  initialPortal: PortalDashboardData | null;
  storeBranding: PortalStoreBranding | null;
  initialEmail?: string;
  initialOrder?: string;
  initialNotice?: string;
}) {
  const isEs = props.locale === "es";
  const [portal, setPortal] = useState<PortalDashboardData | null>(
    props.initialPortal,
  );
  const [authMode, setAuthMode] = useState<AuthMode>(
    props.initialOrder ? "order" : "otp",
  );
  const [email, setEmail] = useState(props.initialEmail ?? "");
  const [orderNumber, setOrderNumber] = useState(props.initialOrder ?? "");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(props.initialNotice ?? "");
  const [pendingOrderUrl, setPendingOrderUrl] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState("");

  // Workspace navigation & interactive state
  const [section, setSection] = useState<PortalSection>("home");
  const [accountSubTab, setAccountSubTab] = useState<"profile" | "support">(
    "profile",
  );
  const [profileName, setProfileName] = useState(
    props.initialPortal?.customerName ?? "",
  );
  const [profilePhone, setProfilePhone] = useState(
    props.initialPortal?.customerPhone ?? "",
  );
  const [profileCountry, setProfileCountry] = useState(
    props.initialPortal?.customerCountry ?? "",
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pass3dId, setPass3dId] = useState<string | null>(null);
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
      setProfileName(data.portal.customerName || "");
      setProfilePhone(data.portal.customerPhone || "");
      setProfileCountry(data.portal.customerCountry || "");
      setSection("home");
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
      setSection("home");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error verificando el código.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleRecoverLicenses(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setInfoMessage("");
    try {
      const res = await fetch("/api/portal/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No pudimos reenviar tus licencias.");
      }
      setInfoMessage(
        data.message ||
          "Si tienes licencias activas con ese correo, te las enviamos ahora.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error reenviando licencias.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setActionBanner(null);
    try {
      const res = await fetch("/api/portal/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: profileName.trim(),
          phone: profilePhone.trim(),
          country: profileCountry.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo guardar el perfil.");
      }
      setPortal((prev) =>
        prev
          ? {
              ...prev,
              customerName: data.profile.name,
              customerPhone: data.profile.phone,
              customerCountry: data.profile.country,
            }
          : prev,
      );
      setActionBanner({
        type: "ok",
        text: "Perfil actualizado correctamente.",
      });
    } catch (err) {
      setActionBanner({
        type: "err",
        text:
          err instanceof Error ? err.message : "Error guardando el perfil.",
      });
    } finally {
      setSavingProfile(false);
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
      // Ignore clipboard permission failures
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

  function renderOrderCard(order: PortalOrderItem) {
    const badge = orderStatusBadge(order.status);
    const gwLabel =
      GATEWAY_LABELS[order.gatewayProvider] ?? order.gatewayProvider;
    return (
      <article
        key={order.id}
        className="card-interactive rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-950 sm:text-base">
                {order.productName}
              </h3>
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
              <span className="font-mono font-semibold text-teal-700">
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
            <div className="mt-1 flex items-center justify-end gap-2.5 text-xs font-semibold">
              {order.status === "paid" && (
                <Link
                  href={`/order/${order.id}/receipt`}
                  target="_blank"
                  className="text-slate-600 hover:text-slate-900 hover:underline"
                >
                  PDF
                </Link>
              )}
              <Link
                href={`/order/${order.id}`}
                className="inline-flex items-center gap-1 text-teal-700 hover:underline"
              >
                {isEs ? "Ver recibo →" : "View receipt →"}
              </Link>
            </div>
          </div>
        </div>

        {order.deliveryContent && (
          <div className="mt-4 border-t border-slate-100 pt-3.5">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isEs ? "Entrega y enlaces de acceso" : "Delivery & access links"}
            </p>
            <div className="whitespace-pre-wrap break-words rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-3 text-xs leading-5 text-slate-700">
              {splitTextWithUrls(order.deliveryContent).map((seg, idx) =>
                seg.type === "url" ? (
                  <a
                    key={idx}
                    href={seg.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-teal-700 underline decoration-teal-500/60 underline-offset-2 hover:text-teal-900"
                  >
                    {seg.value}
                  </a>
                ) : (
                  <span key={idx}>{seg.value}</span>
                ),
              )}
            </div>
          </div>
        )}

        {order.files.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3.5">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isEs ? "Archivos descargables" : "Downloadable files"}
            </p>
            <div className="flex flex-wrap gap-2">
              {order.files.map((file) => (
                <a
                  key={file.id}
                  href={file.downloadUrl}
                  className="inline-flex items-center gap-2 rounded-xl border border-teal-200/80 bg-emerald-50/50 px-3 py-1.5 text-xs font-semibold text-teal-900 transition hover:bg-emerald-100/70"
                >
                  <span>↓</span>
                  <span className="max-w-[220px] truncate">{file.filename}</span>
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
  }

  /* =========================================================================
     SIGNED-OUT ACCESS VIEW (Clean, Minimalist, Zero Dark-Mode Glitches)
     ========================================================================= */
  if (!portal) {
    return (
      <div className="flex min-h-screen flex-col bg-[#fafafa] text-slate-900">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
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
                  <span className="text-sm font-bold text-slate-950">
                    {activeStore.name}
                  </span>
                </>
              ) : (
                <BrandLogo size="sm" />
              )}
            </Link>

            <div className="flex items-center gap-2">
              <Link
                href={backHref}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                {isEs ? "← Volver a la tienda" : "← Back to store"}
              </Link>
              <LanguageToggle initialLocale={props.locale} />
              <ThemeToggle variant="icon" />
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-14">
          {/* Clean Header Above Card */}
          <div className="mb-6">
            <div className="flex items-center gap-3">
              {activeStore ? (
                activeStore.logoUrl ? (
                  <img
                    src={activeStore.logoUrl}
                    alt={activeStore.name}
                    className="h-9 w-9 rounded-xl border border-slate-200/80 object-cover"
                  />
                ) : (
                  <span
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-sm font-extrabold text-white"
                    style={{ backgroundColor: activeStore.primaryColor }}
                  >
                    {activeStore.name.slice(0, 1).toUpperCase()}
                  </span>
                )
              ) : (
                <BrandLogo size="md" showText={false} />
              )}
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-950">
                {isEs ? "Portal de Clientes" : "Customer Portal"}
              </h1>
            </div>
            <p className="mt-2 text-sm text-slate-500">
              {isEs
                ? "Accede a tus compras, licencias, descargas digitales y suscripciones."
                : "Access your purchases, license keys, digital downloads, and subscriptions."}
            </p>
          </div>

          {/* Minimalist Single Card */}
          <section className="rounded-[24px] border border-slate-200/80 bg-white p-6 shadow-[0_10px_34px_-22px_rgba(15,23,42,0.12)] sm:p-8">
            <div className="mb-5">
              <h2 className="text-base font-bold text-slate-950">
                {authMode === "otp"
                  ? isEs ? "Código de acceso por correo" : "Email sign-in code"
                  : authMode === "order"
                    ? isEs ? "Entrar con número de orden" : "Sign in with order number"
                    : isEs ? "Recuperar llaves de licencia" : "Recover license keys"}
              </h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                {authMode === "otp"
                  ? isEs
                    ? "Recibe un código seguro de 6 dígitos que expira en 15 minutos."
                    : "Receive a secure 6-digit verification code valid for 15 minutes."
                  : authMode === "order"
                    ? isEs
                      ? "Usa el correo de tu compra y el número de orden confirmada (ORD-...)."
                      : "Use your purchase email and confirmed order number (ORD-...)."
                    : isEs
                      ? "Te reenviaremos tus llaves de licencia activas y enlaces de descarga por correo."
                      : "We will resend your active license keys and download links via email."}
              </p>
            </div>

            {props.demoMode && (
              <div className="mb-5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5">
                <p className="text-xs font-semibold text-emerald-900">
                  {isEs
                    ? "⚡ Probar Portal de Clientes Demo (1 clic)"
                    : "⚡ Try Demo Customer Portal (1 click)"}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-800/90">
                  {isEs
                    ? "Elige un comprador de ejemplo para ver licencias, suscripciones o envíos:"
                    : "Pick a sample buyer to explore licenses, subscriptions, or shipping tracking:"}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {[
                    {
                      label: isEs ? "Licencia Pro" : "Pro License",
                      email: "alex.rivera@example.com",
                      order: "ORD-DEMO-1001",
                    },
                    {
                      label: isEs ? "Suscripción" : "Subscription",
                      email: "sarah.chen@example.com",
                      order: "ORD-DEMO-1002",
                    },
                    {
                      label: isEs ? "Envío físico" : "Physical Order",
                      email: "elena.gomez@example.com",
                      order: "ORD-ROAST-2001",
                    },
                  ].map((sample) => (
                    <button
                      key={sample.order}
                      type="button"
                      disabled={loading}
                      onClick={async () => {
                        setLoading(true);
                        setError("");
                        setInfoMessage("");
                        try {
                          const res = await fetch("/api/portal/session", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              email: sample.email,
                              orderNumber: sample.order,
                            }),
                          });
                          const data = await res.json();
                          if (!res.ok) {
                            throw new Error(data.error || "Demo portal sign-in failed.");
                          }
                          setPortal(data.portal);
                          setProfileName(data.portal.customerName || "");
                          setProfilePhone(data.portal.customerPhone || "");
                          setProfileCountry(data.portal.customerCountry || "");
                          setSection("home");
                        } catch (err) {
                          setError(
                            err instanceof Error ? err.message : "Demo portal error",
                          );
                        } finally {
                          setLoading(false);
                        }
                      }}
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 shadow-2xs transition hover:bg-emerald-600 hover:text-white disabled:opacity-50"
                    >
                      {sample.label} →
                    </button>
                  ))}
                </div>
              </div>
            )}

            {authMode === "otp" && !otpSent && (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {isEs ? "Correo de compra" : "Purchase email"}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={isEs ? "tu@correo.com" : "you@example.com"}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"
                  />
                </div>

                {/* Clean Toggle Row */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={false}
                  onClick={() => {
                    setAuthMode("order");
                    setError("");
                    setInfoMessage("");
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/80 px-4 py-3 text-left transition hover:bg-slate-100/80"
                >
                  <span className="text-xs font-semibold text-slate-700">
                    {isEs ? "Usar número de orden" : "Use order number instead"}
                  </span>
                  <span className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-300 transition">
                    <span className="inline-block h-4.5 w-4.5 translate-x-1 rounded-full bg-white shadow-xs transition" />
                  </span>
                </button>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary rounded-full px-6 py-2.5 text-xs font-semibold transition disabled:opacity-60"
                  >
                    {loading ? "Enviando código..." : "Enviar código de acceso"}
                  </button>
                </div>
              </form>
            )}

            {authMode === "otp" && otpSent && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={loading || otpCode.length !== 6}
                    className="btn-primary rounded-full px-6 py-2.5 text-xs font-semibold transition disabled:opacity-60"
                  >
                    {loading ? "Verificando..." : "Verificar y entrar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtpCode("");
                      setError("");
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    ← Cambiar correo
                  </button>
                </div>
              </form>
            )}

            {authMode === "order" && (
              <form onSubmit={handleOrderSignIn} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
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

                {/* Clean Toggle Row (Active) */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={true}
                  onClick={() => {
                    setAuthMode("otp");
                    setError("");
                    setInfoMessage("");
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/80 px-4 py-3 text-left transition hover:bg-slate-100/80"
                >
                  <span className="text-xs font-semibold text-slate-700">
                    Usar número de orden
                  </span>
                  <span className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-emerald-600 transition">
                    <span className="inline-block h-4.5 w-4.5 translate-x-5.5 rounded-full bg-white shadow-xs transition" />
                  </span>
                </button>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary rounded-full px-6 py-2.5 text-xs font-semibold transition disabled:opacity-60"
                  >
                    {loading ? "Verificando..." : "Iniciar sesión"}
                  </button>
                </div>
              </form>
            )}

            {authMode === "recover" && (
              <form onSubmit={handleRecoverLicenses} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary rounded-full px-6 py-2.5 text-xs font-semibold transition disabled:opacity-60"
                  >
                    {loading ? "Enviando..." : "Reenviar mis licencias"}
                  </button>
                </div>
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

            <div className="mt-6 border-t border-slate-100 pt-4">
              {authMode === "recover" ? (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("otp");
                    setError("");
                    setInfoMessage("");
                  }}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  ← Volver al inicio de sesión
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("recover");
                    setError("");
                    setInfoMessage("");
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-teal-700 hover:underline"
                >
                  ¿Solo necesitas reenviar tus llaves de licencia por correo?
                </button>
              )}
            </div>
          </section>
        </main>

        <footer className="border-t border-slate-200/80 bg-white py-5">
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-5 sm:flex-row sm:px-6">
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500">
              <Link href="/terms" className="hover:text-slate-900 hover:underline">
                Términos
              </Link>
              <span>·</span>
              <Link href="/refunds" className="hover:text-slate-900 hover:underline">
                Reembolsos
              </Link>
              <span>·</span>
              <Link href="/privacy" className="hover:text-slate-900 hover:underline">
                Privacidad
              </Link>
            </div>
            <PoweredByBadge />
          </div>
        </footer>
      </div>
    );
  }

  /* =========================================================================
     SIGNED-IN WORKSPACE VIEW (Executive Left Sidebar + Clean Main Area)
     ========================================================================= */
  const paidOrdersCount = portal.orders.filter((o) => o.status === "paid").length;
  const activeLicensesCount = portal.licenses.filter(
    (l) => l.status === "active",
  ).length;
  const activeSubsCount = portal.subscriptions.filter(
    (s) => s.status === "active" || s.status === "trialing",
  ).length;
  const displayName = portal.customerName?.trim() || "Cliente verificado";
  const userInitial = (portal.customerName?.trim() || portal.email)
    .slice(0, 1)
    .toUpperCase();

  const navItems: Array<{
    key: PortalSection;
    label: string;
    count?: number;
  }> = [
    { key: "home", label: isEs ? "Inicio" : "Overview" },
    {
      key: "purchases",
      label: isEs ? "Compras" : "Purchases",
      count: portal.orders.length,
    },
    {
      key: "licenses",
      label: isEs ? "Licencias" : "Licenses",
      count: portal.licenses.length,
    },
    {
      key: "subscriptions",
      label: isEs ? "Suscripciones" : "Subscriptions",
      count: portal.subscriptions.length,
    },
    { key: "account", label: isEs ? "Mi cuenta" : "Account" },
  ];

  const sectionTitles: Record<PortalSection, { title: string; subtitle: string }> = {
    home: {
      title: isEs ? "Portal de Clientes" : "Customer Portal",
      subtitle: isEs
        ? "Revisa tus pagos, descarga tus archivos digitales y administra los beneficios incluidos en tus compras."
        : "Review your orders, download digital files, and manage licenses or subscriptions included in your purchases.",
    },
    purchases: {
      title: isEs ? "Compras y Descargas" : "Purchases & Downloads",
      subtitle: isEs
        ? "Historial completo de tus órdenes confirmadas, recibos imprimibles y archivos digitales."
        : "Complete history of your confirmed orders, receipts, and protected digital downloads.",
    },
    licenses: {
      title: isEs ? "Licencias" : "Licenses",
      subtitle: isEs
        ? "Copia tus llaves de licencia, abre tu pase 3D y libera dispositivos activos cuando cambies de servidor."
        : "Copy your license keys, view your 3D holographic pass, and manage active devices when moving servers.",
    },
    subscriptions: {
      title: isEs ? "Suscripciones" : "Subscriptions",
      subtitle: isEs
        ? "Consulta tus planes recurrentes, próximas fechas de renovación y cancela en cualquier momento."
        : "View your recurring plans, upcoming renewal dates, and cancel anytime.",
    },
    account: {
      title: isEs ? "Mi cuenta" : "My Account",
      subtitle: isEs
        ? "Detalles de tu sesión activa, canales de soporte y enlaces legales de la tienda."
        : "Your active session details, support channels, and store legal links.",
    },
  };

  return (
    <div className="flex min-h-screen bg-[#fafafa] text-slate-900">
      {/* LEFT SIDEBAR (Desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white lg:flex">
        <div className="p-5">
          {/* Brand Header */}
          <Link href={backHref} className="inline-flex items-center gap-2.5">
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
                <span className="truncate text-sm font-extrabold tracking-tight text-slate-950">
                  {activeStore.name}
                </span>
              </>
            ) : (
              <BrandLogo size="sm" />
            )}
          </Link>

          {/* Navigation */}
          <p className="mt-8 px-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
            {isEs ? "Portal de clientes" : "Customer portal"}
          </p>
          <nav className="mt-2 space-y-1">
            {navItems.map((item) => {
              const active = section === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSection(item.key)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                    active
                      ? "bg-slate-100 text-slate-950"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <span className={active ? "text-teal-700" : "text-slate-400"}>
                      <NavIcon name={item.key} />
                    </span>
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === "number" && item.count > 0 && (
                    <span className="rounded-full bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 border-t border-slate-100 pt-4">
            <Link
              href={backHref}
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <span>←</span>
              <span>Volver a la tienda</span>
            </Link>
          </div>
        </div>

        {/* Sidebar Footer: Signed-in User + Powered by PayFlan */}
        <div className="border-t border-slate-200/80 p-4 space-y-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Sesión iniciada
            </p>
            <div className="mt-2 flex items-center gap-2.5">
              <span className="btn-primary inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                {userInitial}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900">
                  {displayName}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {portal.email}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-1">
            <PoweredByBadge />
          </div>
        </div>
      </aside>

      {/* RIGHT WORKSPACE COLUMN */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg:hidden">
                <BrandLogo size="sm" />
              </div>
              <h1 className="hidden truncate text-lg font-extrabold tracking-tight text-slate-950 lg:block">
                {sectionTitles[section].title}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 sm:inline-flex">
                {portal.email}
              </span>
              <LanguageToggle initialLocale={isEs ? "es" : "en"} />
              <ThemeToggle variant="icon" />
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                {isEs ? "Salir" : "Sign out"}
              </button>
            </div>
          </div>

          {/* Mobile Horizontal Nav */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 px-5 py-2 lg:hidden">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  section === item.key
                    ? "btn-primary"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        {/* Main Workspace Body */}
        <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-5 py-7 sm:px-8 sm:py-9">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-950 lg:hidden">
              {sectionTitles[section].title}
            </h1>
            <p className="text-sm text-slate-500">
              {sectionTitles[section].subtitle}
            </p>
          </div>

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

          {/* ======================== HOME OVERVIEW ======================== */}
          {section === "home" && (
            <>
              {/* 3 Clean KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setSection("purchases")}
                  className="card-interactive flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-2xs"
                >
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {isEs ? "Compras confirmadas" : "Confirmed orders"}
                    </p>
                    <p className="mt-3 text-3xl font-extrabold text-slate-950 tabular-nums">
                      {paidOrdersCount}
                    </p>
                  </div>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/70">
                    <NavIcon name="purchases" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("licenses")}
                  className="card-interactive flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-2xs"
                >
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {isEs ? "Licencias activas" : "Active licenses"}
                    </p>
                    <p className="mt-3 text-3xl font-extrabold text-slate-950 tabular-nums">
                      {activeLicensesCount}
                    </p>
                  </div>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70">
                    <NavIcon name="licenses" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("subscriptions")}
                  className="card-interactive flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-2xs"
                >
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {isEs ? "Suscripciones activas" : "Active subscriptions"}
                    </p>
                    <p className="mt-3 text-3xl font-extrabold text-slate-950 tabular-nums">
                      {activeSubsCount}
                    </p>
                  </div>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/70">
                    <NavIcon name="subscriptions" />
                  </span>
                </button>
              </div>

              {/* Purchase Summary Section */}
              <section className="space-y-4">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-950">
                      Resumen de compras
                    </h2>
                    <p className="text-xs text-slate-500">
                      Selecciona una compra para descargar tus archivos o abrir el recibo completo.
                    </p>
                  </div>
                  <span className="text-xs font-medium text-slate-400 tabular-nums">
                    {portal.orders.length} en total
                  </span>
                </div>

                {portal.orders.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-12 text-center">
                    <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                      <NavIcon name="purchases" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-slate-900">
                      Sin compras registradas
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Las compras completadas con este correo aparecerán aquí.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {portal.orders.slice(0, 5).map(renderOrderCard)}
                    {portal.orders.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setSection("purchases")}
                        className="text-xs font-semibold text-teal-700 hover:underline"
                      >
                        Ver todas las compras ({portal.orders.length}) →
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* Subscriptions Quick Section */}
              <section className="space-y-4">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-950">
                      Suscripciones
                    </h2>
                    <p className="text-xs text-slate-500">
                      Tus planes recurrentes y su estado actual.
                    </p>
                  </div>
                  {portal.subscriptions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSection("subscriptions")}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      Administrar →
                    </button>
                  )}
                </div>

                {portal.subscriptions.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-10 text-center">
                    <p className="text-sm font-semibold text-slate-700">
                      No tienes suscripciones activas
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Tus planes mensuales o anuales aparecerán aquí cuando actives uno.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {portal.subscriptions.slice(0, 3).map((sub) => {
                      const badge = subscriptionStatusBadge(sub.status);
                      return (
                        <div
                          key={sub.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-bold text-slate-950">
                                {sub.productName}
                              </p>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {GATEWAY_LABELS[sub.gatewayProvider] ??
                                sub.gatewayProvider}
                              {sub.currentPeriodEnd &&
                              sub.status !== "cancelled"
                                ? ` · Próxima renovación: ${formatDateEs(sub.currentPeriodEnd)}`
                                : ""}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSection("subscriptions")}
                            className="text-xs font-semibold text-teal-700 hover:underline"
                          >
                            Gestionar →
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ======================== PURCHASES ======================== */}
          {section === "purchases" && (
            <div className="space-y-4">
              {portal.orders.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-12 text-center text-sm text-slate-500">
                  Aún no tienes órdenes confirmadas en esta tienda.
                </div>
              ) : (
                portal.orders.map(renderOrderCard)
              )}
            </div>
          )}

          {/* ======================== LICENSES ======================== */}
          {section === "licenses" && (
            <div className="space-y-4">
              {portal.licenses.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-12 text-center text-sm text-slate-500">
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
                            <h3 className="text-base font-bold text-slate-950">
                              {lic.productName}
                            </h3>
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
                            {isEs ? "Asientos:" : "Seats:"}{" "}
                            <strong className="text-slate-700">
                              {lic.seatLimit ?? (isEs ? "Ilimitados" : "Unlimited")}
                            </strong>
                            {" · "}
                            {isEs ? "Vigencia:" : "Validity:"}{" "}
                            <strong className="text-slate-700">
                              {lic.expiresAt
                                ? `${isEs ? "Vence" : "Expires"} ${formatDateEs(lic.expiresAt)}`
                                : isEs
                                  ? "Vitalicia"
                                  : "Lifetime"}
                            </strong>
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200/80 bg-emerald-50/50 px-4 py-3">
                        <code className="select-all break-all font-mono text-xs font-bold text-slate-900 sm:text-sm">
                          {lic.licenseKey}
                        </code>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPass3dId((curr) =>
                                curr === lic.id ? null : lic.id,
                              )
                            }
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            {pass3dId === lic.id
                              ? isEs
                                ? "Ocultar pase 3D"
                                : "Hide 3D pass"
                              : isEs
                                ? "🪪 Pase 3D"
                                : "🪪 3D Pass"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyLicense(lic.id, lic.licenseKey)
                            }
                            className="rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-emerald-50"
                          >
                            {isCopied
                              ? isEs
                                ? "✓ Copiada"
                                : "✓ Copied"
                              : isEs
                                ? "Copiar clave"
                                : "Copy key"}
                          </button>
                        </div>
                      </div>

                      {pass3dId === lic.id && (
                        <div className="mt-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                          <LicensePassCard3D
                            storeName={lic.store?.name || activeStore?.name || "PayFlan"}
                            storeSlug={lic.store?.slug || activeStore?.slug}
                            storeLogoUrl={
                              lic.store ? lic.store.logoUrl : activeStore?.logoUrl
                            }
                            storePrimaryColor={
                              lic.store?.primaryColor || activeStore?.primaryColor
                            }
                            productName={
                              lic.variantName
                                ? `${lic.productName} · ${lic.variantName}`
                                : lic.productName
                            }
                            holderName={portal.customerName || portal.email}
                            licenseKey={lic.licenseKey}
                            issuedAt={lic.createdAt}
                            verifyUrl={
                              typeof window !== "undefined"
                                ? `${window.location.origin}/portal`
                                : "/portal"
                            }
                            locale={isEs ? "es" : "en"}
                            compact
                          />
                        </div>
                      )}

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
                        ) : lic.licenseKey.startsWith("PAYLIC1.") ? (
                          <p className="text-slate-600">
                            {isEs
                              ? "✓ Token criptográfico Ed25519 activo — la vinculación y transferencia de instancia se gestiona directo desde tu PayFlan (Dashboard → Multi-tienda & Pro)."
                              : "✓ Active Ed25519 cryptographic token — instance activation and transfer are managed directly inside your PayFlan server (Dashboard → Multi-store & Pro)."}
                          </p>
                        ) : (
                          <p className="text-slate-500">
                            {isEs
                              ? "Lista para activar en tu servidor o app (si usa servidor de licencias externo, la activación se gestiona desde tu panel)."
                              : "Ready to activate on your server or app (if validated via an external license vault, activation is managed from your app panel)."}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* ======================== SUBSCRIPTIONS ======================== */}
          {section === "subscriptions" && (
            <div className="space-y-4">
              {portal.subscriptions.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-12 text-center text-sm text-slate-500">
                  No tienes suscripciones activas o anteriores en esta tienda.
                </div>
              ) : (
                portal.subscriptions.map((sub) => {
                  const badge = subscriptionStatusBadge(sub.status);
                  const gwLabel =
                    GATEWAY_LABELS[sub.gatewayProvider] ?? sub.gatewayProvider;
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
                          <h3 className="text-base font-bold text-slate-950">
                            {sub.productName}
                          </h3>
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
                                onClick={() => handleCancelSubscription(sub.id)}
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

          {/* ======================== ACCOUNT ======================== */}
          {section === "account" && (
            <div className="grid items-start gap-5 lg:grid-cols-12">
              {/* Main Account Card */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs lg:col-span-8 sm:p-7">
                {accountSubTab === "profile" ? (
                  <form onSubmit={handleSaveProfile} className="space-y-6">
                    <div>
                      <h2 className="text-base font-bold text-slate-950">
                        Detalles del perfil
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Tu nombre aparece en el portal de clientes y en futuros comprobantes.
                      </p>
                    </div>

                    <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
                      <span className="btn-primary inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-extrabold shadow-xs">
                        {userInitial}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-950">
                          {displayName}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {portal.email}
                        </p>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Nombre
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={80}
                          value={profileName}
                          onChange={(e) => setProfileName(e.target.value)}
                          placeholder="Tu nombre completo"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"
                        />
                        <p className="mt-1.5 text-[11px] text-slate-400">
                          Tu correo está vinculado a tu historial de compras y no puede cambiarse.
                        </p>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Correo electrónico
                        </label>
                        <input
                          type="email"
                          disabled
                          value={portal.email}
                          className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-sm text-slate-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Teléfono (opcional)
                        </label>
                        <input
                          type="text"
                          maxLength={32}
                          value={profilePhone}
                          onChange={(e) => setProfilePhone(e.target.value)}
                          placeholder="+502 0000-0000"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          País (opcional)
                        </label>
                        <input
                          type="text"
                          maxLength={64}
                          value={profileCountry}
                          onChange={(e) => setProfileCountry(e.target.value)}
                          placeholder="Guatemala"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-2">
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="btn-primary rounded-full px-5 py-2.5 text-xs font-semibold transition disabled:opacity-60"
                      >
                        {savingProfile ? "Guardando..." : "Guardar perfil"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-base font-bold text-slate-950">
                        Soporte y políticas
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Canales de contacto y condiciones aplicables a tus compras.
                      </p>
                    </div>

                    {activeStore?.supportEmail ? (
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                        <p className="text-xs font-semibold text-slate-700">
                          ¿Necesitas ayuda con un pago, factura o licencia?
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Escríbenos directamente indicando tu número de orden para atención prioritaria.
                        </p>
                        <a
                          href={`mailto:${activeStore.supportEmail}`}
                          className="btn-primary mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold"
                        >
                          Escribir a {activeStore.supportEmail}
                        </a>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Consulta los términos y políticas vigentes para tus compras:
                      </p>
                    )}

                    <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-4 text-xs font-medium text-slate-600">
                      <Link
                        href="/terms"
                        className="rounded-lg border border-slate-200 px-3 py-1.5 hover:bg-slate-50 hover:text-slate-950"
                      >
                        Términos de Servicio
                      </Link>
                      <Link
                        href="/refunds"
                        className="rounded-lg border border-slate-200 px-3 py-1.5 hover:bg-slate-50 hover:text-slate-950"
                      >
                        Política de Reembolsos
                      </Link>
                      <Link
                        href="/privacy"
                        className="rounded-lg border border-slate-200 px-3 py-1.5 hover:bg-slate-50 hover:text-slate-950"
                      >
                        Privacidad
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Mini Menu Card */}
              <aside className="rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-2xs lg:col-span-4">
                <button
                  type="button"
                  onClick={() => setAccountSubTab("profile")}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                    accountSubTab === "profile"
                      ? "bg-slate-100 text-slate-950"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <NavIcon name="account" />
                  <span>Detalles del perfil</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAccountSubTab("support")}
                  className={`mt-1 flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                    accountSubTab === "support"
                      ? "bg-slate-100 text-slate-950"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                    <path d="M12 17h.01" />
                  </svg>
                  <span>Soporte y políticas</span>
                </button>
                <div className="my-2 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold text-red-600 transition hover:bg-red-50"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span>Cerrar sesión</span>
                </button>
              </aside>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
