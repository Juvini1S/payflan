"use client";

import { useState } from "react";

export function GitHubAccessClaimCard(props: {
  orderId: string;
  repo: string;
  initialUsername?: string | null;
}) {
  const [username, setUsername] = useState(props.initialUsername || "");
  const [grantedUser, setGrantedUser] = useState(props.initialUsername || "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(props.orderId)}/github-access`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username }),
        },
      );
      const data = (await res.json()) as {
        ok?: boolean;
        username?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "No se pudo enviar la invitación de GitHub.");
        return;
      }
      setGrantedUser(data.username || username.trim());
      setMessage(data.message || "Invitación enviada correctamente.");
    } catch {
      setError("Error de red al conectar con GitHub.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Acceso a Repositorio Privado (GitHub)
        </p>
        <span className="rounded-md bg-slate-200/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
          {props.repo}
        </span>
      </div>

      {grantedUser ? (
        <div className="mt-2.5 space-y-2 text-xs text-emerald-800">
          <p>
            ✓ Invitación enviada a <strong>@{grantedUser}</strong>. Revisa tus
            notificaciones o correo de GitHub para aceptar el acceso de lectura.
          </p>
          <a
            href={`https://github.com/${props.repo}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block font-semibold text-emerald-700 underline"
          >
            Abrir repositorio en GitHub →
          </a>
        </div>
      ) : (
        <form onSubmit={handleClaim} className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Tu usuario de GitHub (ej. octocat)"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={busy || !username.trim()}
            className="btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Invitando..." : "Recibir invitación"}
          </button>
        </form>
      )}

      {message && !grantedUser && (
        <p className="mt-2 text-xs text-emerald-700">{message}</p>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
