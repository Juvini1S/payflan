"use client";

import { useState } from "react";

export function RecoverLicensesForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResult("");
    setError("");
    try {
      const res = await fetch("/api/portal/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || "No se pudo procesar la solicitud.");
      } else {
        setResult(
          data.message ||
            "Si existen licencias activas asociadas a ese correo, te las enviamos.",
        );
        setEmail("");
      }
    } catch {
      setError("Error de red al enviar la solicitud.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      id="recover"
      className="rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <h2 className="text-lg font-bold tracking-tight text-slate-900">
        ¿Olvidaste tu número de orden o perdiste tu licencia?
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Ingresa el correo con el que compraste y te reenviaremos todas tus
        claves de licencia activas y enlaces de descarga.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@correo.com"
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          {loading ? "Enviando..." : "Reenviar mis licencias"}
        </button>
      </form>

      {result && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
          {result}
        </p>
      )}
      {error && (
        <p className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
