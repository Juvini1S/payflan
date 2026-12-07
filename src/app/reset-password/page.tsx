"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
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
      <div className="space-y-4">
        <p className="text-sm text-red-700">
          El enlace de recuperación es inválido o está incompleto.
        </p>
        <Link
          href="/login"
          className="inline-block rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Volver a iniciar sesión
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
          ¡Listo! Tu contraseña se actualizó correctamente.
        </div>
        <Link
          href="/login"
          className="inline-block w-full rounded-xl bg-teal-700 py-2.5 text-center text-sm font-semibold text-white hover:bg-teal-800"
        >
          Iniciar sesión ahora
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
      <div>
        <label className="block text-sm font-medium text-slate-700">
          Nueva contraseña
        </label>
        <input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mínimo 8 caracteres"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700">
          Confirmar contraseña
        </label>
        <input
          type="password"
          required
          minLength={8}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Repite tu contraseña"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
        />
      </div>
      {error && (
        <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:opacity-95 disabled:opacity-60"
      >
        {loading ? "Guardando..." : "Guardar nueva contraseña"}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50/55 via-[#f8fafc] to-sky-50/65 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
        <Link
          href="/login"
          className="inline-flex items-center gap-2 text-sm font-semibold text-teal-700 hover:text-teal-900"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 via-teal-500 to-sky-600 text-xs font-bold text-white">
            P
          </span>
          <span>← Volver a iniciar sesión</span>
        </Link>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
          Elegir nueva contraseña
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Ingresa tu nueva contraseña para acceder a tu cuenta.
        </p>
        <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Cargando...</p>}>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}
