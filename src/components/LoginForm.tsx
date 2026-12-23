"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ThemeToggle } from "./ThemeToggle";
import { LanguageToggle } from "./LanguageToggle";
import { CustomSelect } from "./CustomSelect";
import { BrandLogo } from "./BrandLogo";
import type { AppLocale } from "@/lib/i18n";
import { DEMO_EMAIL, DEMO_PASSWORD } from "@/lib/demo-mode";

export function LoginForm(props: {
  locale?: AppLocale;
  demoMode?: boolean;
  allowRegistration?: boolean;
  isFirstSetup?: boolean;
  initialMode?: "login" | "register";
}) {
  const isEs = props.locale === "es";
  const allowRegistration = props.allowRegistration ?? true;
  const isFirstSetup = props.isFirstSetup ?? false;
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register" | "forgot">(
    props.initialMode ?? (isFirstSetup ? "register" : "login"),
  );
  const [name, setName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [storeType, setStoreType] = useState<"digital" | "physical" | "hybrid">(
    "digital",
  );
  const [currency, setCurrency] = useState(isEs ? "GTQ" : "USD");
  const [email, setEmail] = useState(props.demoMode ? DEMO_EMAIL : "");
  const [password, setPassword] = useState(props.demoMode ? DEMO_PASSWORD : "");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = (await res.json()) as { error?: string; message?: string };
        if (!res.ok) {
          throw new Error(data.error || "No se pudo enviar el enlace.");
        }
        setNotice(
          data.message ||
            "Si existe una cuenta con ese correo, te enviamos un enlace para restablecer tu contraseña.",
        );
        return;
      }

      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? {
              name,
              storeName: storeName || undefined,
              storeType,
              defaultCurrency: currency,
              email,
              password,
            }
          : { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Credenciales inválidas.");
      }
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error inesperado");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-[#fafafa] lg:grid-cols-12">
      {/* LEFT SHOWCASE PANEL (Desktop — adapts seamlessly to Light & Dark mode) */}
      <aside className="landing-hero-surface relative hidden flex-col justify-between overflow-hidden border-r border-slate-200/80 p-10 text-slate-900 lg:col-span-5 lg:flex xl:p-14">
        {/* Top Brand */}
        <div className="relative z-10 flex items-center justify-between">
          <Link href="/">
            <BrandLogo size="md" />
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-white/90 px-3 py-1 text-[11px] font-semibold text-emerald-800 shadow-2xs">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Self-hosted · PCI-free
          </span>
        </div>

        {/* Center Pitch & Highlights */}
        <div className="relative z-10 my-auto py-10">
          <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-950 xl:text-[34px]">
            {isEs
              ? "Cobra directo con tu propia infraestructura."
              : "Accept payments on your own infrastructure."}
          </h2>
          <p className="mt-3.5 max-w-md text-sm leading-6 text-slate-600">
            {isEs
              ? "Administra tus productos digitales y físicos, licencias, suscripciones y pasarelas desde un solo panel, sin comisiones intermedias."
              : "Manage digital & physical products, software licenses, subscriptions, and 15 gateways from one panel with 0% platform fees."}
          </p>

          <div className="mt-8 space-y-4">
            <div className="card-interactive group flex cursor-default items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] backdrop-blur-xs">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/80 transition group-hover:scale-110">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <line x1="2" y1="10" x2="22" y2="10" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold text-slate-950 transition group-hover:text-teal-700">
                  {isEs
                    ? "15 pasarelas locales y globales"
                    : "15 global & local gateways"}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-slate-600">
                  {isEs
                    ? "Whop, PayPal, Recurrente GT, Stripe, Mercado Pago, transferencias bancarias y conversión GTQ / USD automática."
                    : "Whop, PayPal, Recurrente, Stripe, Mercado Pago, local bank transfers, and automatic multi-currency conversion."}
                </p>
              </div>
            </div>

            <div className="card-interactive group flex cursor-default items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] backdrop-blur-xs">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/80 transition group-hover:scale-110">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold text-slate-950 transition group-hover:text-teal-700">
                  {isEs
                    ? "Licencias, descargas y webhooks HMAC"
                    : "Licenses, downloads & HMAC webhooks"}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-slate-600">
                  {isEs
                    ? "Emisión inmediata tras cada pago, portal de clientes y alertas nativas a Telegram."
                    : "Instant delivery after payment, 24/7 customer portal with 3D passes, and native Telegram alerts."}
                </p>
              </div>
            </div>

            <div className="card-interactive group flex cursor-default items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] backdrop-blur-xs">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-teal-700 ring-1 ring-emerald-200/80 transition group-hover:scale-110">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold text-slate-950 transition group-hover:text-teal-700">
                  {isEs
                    ? "Seguridad blindada de fábrica"
                    : "Hardened security out of the box"}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-slate-600">
                  {isEs
                    ? "Credenciales cifradas AES-256-GCM, protección CSRF, rate limit y verificación estricta de firmas."
                    : "AES-256-GCM encrypted credentials, CSRF protection, rate limiting, and strict signature verification."}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Trust Strip */}
        <div className="relative z-10 flex items-center justify-between border-t border-slate-200/80 pt-5 text-[11px] font-medium text-slate-500">
          <span>AES-256-GCM · HttpOnly JWT · CSRF</span>
          <span>Docker &amp; Cloudflare</span>
        </div>
      </aside>

      {/* RIGHT AUTH PANEL */}
      <main className="flex flex-col justify-between px-5 py-6 sm:px-10 lg:col-span-7 lg:px-14 lg:py-10">
        {/* Top Utility Bar */}
        <div className="mx-auto flex w-full max-w-md items-center justify-between lg:max-w-none">
          <div className="flex items-center gap-3">
            <Link href="/" className="lg:hidden">
              <BrandLogo size="sm" />
            </Link>
            <Link
              href="/"
              className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-slate-900 lg:inline-flex"
            >
              <span>←</span>
              <span>{isEs ? "Volver al inicio" : "Back to home"}</span>
            </Link>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              href="/portal"
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              {isEs ? "Portal de Clientes" : "Customer Portal"}
            </Link>
            <LanguageToggle initialLocale={props.locale} />
            <ThemeToggle variant="icon" />
          </div>
        </div>

        {/* Form Card */}
        <div className="mx-auto my-auto w-full max-w-[420px] py-8">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-7 shadow-[0_12px_36px_rgba(9,9,11,0.06)] sm:p-8">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {mode === "register"
                  ? isEs ? "Configuración inicial" : "Initial setup"
                  : mode === "forgot"
                    ? isEs ? "Recuperación segura" : "Secure recovery"
                    : isEs ? "Panel de comercio" : "Merchant dashboard"}
              </span>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
                {mode === "register"
                  ? isEs ? "Crear cuenta y tienda" : "Create account & store"
                  : mode === "forgot"
                    ? isEs ? "Restablecer contraseña" : "Reset password"
                    : isEs ? "Bienvenido de vuelta" : "Welcome back"}
              </h1>
              <p className="mt-1.5 text-sm text-slate-500">
                {mode === "register"
                  ? isEs
                    ? "Configura tu cuenta de administrador y tu primera tienda en segundos."
                    : "Set up your owner account and first store in seconds."
                  : mode === "forgot"
                    ? isEs
                      ? "Te enviaremos un enlace de un solo uso válido por 30 minutos."
                      : "We'll send you a one-time reset link valid for 30 minutes."
                    : isEs
                      ? "Inicia sesión para gestionar ventas, licencias y pasarelas."
                      : "Sign in to manage orders, licenses, and payment gateways."}
              </p>
            </div>

            {props.demoMode && mode === "login" && (
              <div className="mt-5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5">
                <p className="text-xs font-semibold text-emerald-900">
                  {isEs
                    ? "Demo interactiva (solo lectura · Pro activo)"
                    : "Interactive Live Demo (read-only · Pro unlocked)"}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-emerald-800/90">
                  {DEMO_EMAIL} / {DEMO_PASSWORD}
                </p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setError("");
                    setLoading(true);
                    try {
                      const res = await fetch("/api/auth/login", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          email: DEMO_EMAIL,
                          password: DEMO_PASSWORD,
                        }),
                      });
                      const data = (await res.json()) as { error?: string };
                      if (!res.ok) {
                        throw new Error(data.error || "Demo login failed.");
                      }
                      router.push("/dashboard");
                      router.refresh();
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "Demo login error",
                      );
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="btn-primary mt-2.5 w-full rounded-xl py-2.5 text-xs font-bold text-white transition disabled:opacity-60"
                >
                  {loading
                    ? isEs ? "Entrando..." : "Entering demo..."
                    : isEs ? "⚡ Entrar a la Demo en 1 clic" : "⚡ Enter Live Demo (1 click)"}
                </button>
              </div>
            )}

            {allowRegistration && !isFirstSetup && mode !== "forgot" && (
              <div className="mt-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError("");
                    setNotice("");
                  }}
                  className={`rounded-lg py-2 transition ${
                    mode === "login"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {isEs ? "Entrar" : "Sign in"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError("");
                    setNotice("");
                  }}
                  className={`rounded-lg py-2 transition ${
                    mode === "register"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {isEs ? "Registrarse" : "Sign up"}
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === "register" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Tu nombre
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                      placeholder="Ej. Andrea López"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                        Nombre de la tienda
                      </label>
                      <input
                        type="text"
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                        placeholder="Mi Tienda Digital"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                        Moneda
                      </label>
                      <div className="mt-1.5">
                        <CustomSelect
                          ariaLabel="Moneda"
                          value={currency}
                          onChange={setCurrency}
                          options={[
                            { value: "GTQ", label: "GTQ" },
                            { value: "USD", label: "USD" },
                            { value: "MXN", label: "MXN" },
                            { value: "EUR", label: "EUR" },
                          ]}
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      ¿Qué vas a vender?
                    </label>
                    <div className="mt-1.5 grid grid-cols-3 gap-2">
                      {(
                        [
                          ["digital", "Digital / SaaS", "Licencias y archivos"],
                          ["physical", "Tienda Física", "Stock y envíos"],
                          ["hybrid", "Híbrida", "Ambos tipos"],
                        ] as const
                      ).map(([id, title, sub]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setStoreType(id)}
                          className={`rounded-xl border px-2.5 py-2 text-left transition ${
                            storeType === id
                              ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/30 dark:bg-emerald-500/15"
                              : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/15 dark:bg-zinc-900"
                          }`}
                        >
                          <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                            {title}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                            {sub}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  placeholder="tu@correo.com"
                />
              </div>

              {mode !== "forgot" && (
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Contraseña
                    </label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("forgot");
                          setError("");
                          setNotice("");
                        }}
                        className="text-xs font-semibold text-teal-700 hover:underline"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    )}
                  </div>
                  <div className="relative mt-1.5">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      autoComplete={
                        mode === "register" ? "new-password" : "current-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-11 text-sm"
                      placeholder="Mínimo 8 caracteres"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? "Ocultar contraseña"
                          : "Mostrar contraseña"
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-slate-700"
                    >
                      {showPassword ? (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {notice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium leading-5 text-emerald-800">
                  {notice}
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium leading-5 text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold transition disabled:opacity-60"
              >
                {loading && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                )}
                <span>
                  {loading
                    ? "Procesando..."
                    : mode === "register"
                      ? "Crear cuenta y tienda"
                      : mode === "forgot"
                        ? "Enviar enlace de recuperación"
                        : "Iniciar sesión"}
                </span>
              </button>

              {mode === "forgot" && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError("");
                    setNotice("");
                  }}
                  className="w-full py-1 text-center text-xs font-medium text-slate-500 hover:text-slate-900 hover:underline"
                >
                  ← Volver a iniciar sesión
                </button>
              )}
            </form>
          </div>

          <p className="mt-5 text-center text-xs text-slate-500">
            ¿Buscas una compra o licencia?{" "}
            <Link
              href="/portal"
              className="font-semibold text-teal-700 hover:underline"
            >
              Entra al Portal de Clientes →
            </Link>
          </p>
        </div>

        {/* Bottom Legal */}
        <div className="mx-auto flex w-full max-w-md items-center justify-center gap-4 text-[11px] text-slate-400 lg:max-w-none">
          <Link href="/terms" className="hover:text-slate-700 hover:underline">
            Términos
          </Link>
          <span>·</span>
          <Link href="/privacy" className="hover:text-slate-700 hover:underline">
            Privacidad
          </Link>
          <span>·</span>
          <Link href="/refunds" className="hover:text-slate-700 hover:underline">
            Reembolsos
          </Link>
        </div>
      </main>
    </div>
  );
}
