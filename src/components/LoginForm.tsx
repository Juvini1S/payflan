"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ThemeToggle } from "./ThemeToggle";
import { CustomSelect } from "./CustomSelect";

export function LoginForm(props: { allowRegistration?: boolean }) {
  const allowRegistration = props.allowRegistration ?? true;
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register" | "forgot">(
    allowRegistration ? "login" : "login",
  );
  const [name, setName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [currency, setCurrency] = useState("GTQ");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
        throw new Error(data.error || "Authentication failed");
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
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50/60 via-slate-50 to-sky-50/70 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-teal-700 hover:text-teal-900"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 via-teal-500 to-sky-600 text-xs font-bold text-white">
              P
            </span>
            <span>Payments</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-xs font-medium text-slate-400 hover:text-slate-600"
            >
              ← Inicio
            </Link>
            <ThemeToggle variant="icon" />
          </div>
        </div>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
          {mode === "register"
            ? "Crear cuenta y tienda"
            : mode === "forgot"
              ? "Restablecer contraseña"
              : "Iniciar sesión"}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {mode === "register"
            ? "Configura tu primera tienda en GTQ o USD."
            : mode === "forgot"
              ? "Te enviaremos un enlace válido por 30 minutos a tu correo."
              : "Accede a tu panel de administración."}
        </p>

        {allowRegistration && (
          <div className="mt-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
                setNotice("");
              }}
              className={`rounded-lg py-2 ${mode === "login" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"}`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
                setNotice("");
              }}
              className={`rounded-lg py-2 ${mode === "register" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"}`}
            >
              Registrarse
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === "register" && (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Tu nombre
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/40 focus:bg-white px-3.5 py-2.5 text-sm"
                  placeholder="Tu nombre"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-slate-700">
                    Nombre de la tienda
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/40 focus:bg-white px-3.5 py-2.5 text-sm"
                    placeholder="Mi Tienda GT"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Moneda
                  </label>
                  <div className="mt-1">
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
            </>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Correo electrónico
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/40 focus:bg-white px-3.5 py-2.5 text-sm"
              placeholder="hola@ejemplo.com"
            />
          </div>

          {mode !== "forgot" && (
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium text-slate-700">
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
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/40 focus:bg-white px-3.5 py-2.5 text-sm"
                placeholder="Mínimo 8 caracteres"
              />
            </div>
          )}

          {notice && (
            <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
              {notice}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 py-2.5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 disabled:opacity-60"
          >
            {loading
              ? "Procesando..."
              : mode === "register"
                ? "Crear cuenta"
                : mode === "forgot"
                  ? "Enviar enlace de recuperación"
                  : "Iniciar sesión"}
          </button>
        </form>
      </div>
    </div>
  );
}
