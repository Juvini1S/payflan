"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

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
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="text-sm font-semibold text-teal-700">
          ← Volver a Payments
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">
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
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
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
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    placeholder="Mi Tienda GT"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Moneda
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  >
                    <option value="GTQ">GTQ</option>
                    <option value="USD">USD</option>
                    <option value="MXN">MXN</option>
                    <option value="EUR">EUR</option>
                  </select>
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
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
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
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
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
            className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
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
