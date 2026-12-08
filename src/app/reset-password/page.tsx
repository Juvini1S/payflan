"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "No se pudo cambiar la contraseña.");
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error inesperado");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="mt-5 space-y-4">
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700">
          El enlace de recuperación es inválido o está incompleto.
        </div>
        <Link
          href="/login"
          className="btn-primary block w-full rounded-xl py-2.5 text-center text-sm font-semibold transition"
        >
          Volver a iniciar sesión
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="mt-5 space-y-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          ¡Listo! Tu contraseña se actualizó correctamente.
        </div>
        <Link
          href="/login"
          className="btn-primary block w-full rounded-xl py-2.5 text-center text-sm font-semibold transition"
        >
          Iniciar sesión ahora
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4">
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
          Nueva contraseña
        </label>
        <div className="relative mt-1.5">
          <input
            type={showPassword ? "text" : "password"}
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres"
            className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-11 text-sm"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-slate-700"
          >
            {showPassword ? "Ocultar" : "Ver"}
          </button>
        </div>
      </div>
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
          Confirmar contraseña
        </label>
        <input
          type={showPassword ? "text" : "password"}
          required
          minLength={8}
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Repite tu contraseña"
          className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
        />
      </div>
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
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
        <span>{loading ? "Guardando..." : "Guardar nueva contraseña"}</span>
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#fafafa] px-5 py-6 sm:px-10">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <Link
          href="/login"
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 transition hover:text-slate-900"
        >
          <span>←</span>
          <span>Volver a iniciar sesión</span>
        </Link>
        <ThemeToggle variant="icon" />
      </div>

      <div className="mx-auto my-auto w-full max-w-[420px] py-8">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-7 shadow-[0_12px_36px_rgba(9,9,11,0.06)] sm:p-8">
          <BrandLogo size="sm" />
          <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-slate-900">
            Elegir nueva contraseña
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Ingresa tu nueva contraseña para volver a acceder a tu panel.
          </p>
          <Suspense
            fallback={<p className="mt-4 text-sm text-slate-500">Cargando...</p>}
          >
            <ResetPasswordForm />
          </Suspense>
        </div>
      </div>

      <p className="text-center text-[11px] text-slate-400">
        Enlace de un solo uso · Expiración automática en 30 minutos
      </p>
    </div>
  );
}
