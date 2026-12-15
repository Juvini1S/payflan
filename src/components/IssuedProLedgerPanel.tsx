"use client";

import { useCallback, useEffect, useState } from "react";

interface IssuedProRow {
  id: string;
  licenseKey: string;
  holderEmail: string;
  holderName: string;
  note: string;
  source: "manual" | "checkout";
  orderId: string | null;
  tokenPreview: string;
  token: string;
  maxStores: number | null;
  expiresAt: string | null;
  createdAt: string;
}

export function IssuedProLedgerPanel() {
  const [email, setEmail] = useState("");
  const [holderName, setHolderName] = useState("");
  const [note, setNote] = useState("");
  const [maxStores, setMaxStores] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [freshToken, setFreshToken] = useState("");
  const [error, setError] = useState("");

  const [rows, setRows] = useState<IssuedProRow[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadLedger = useCallback(async (q = "") => {
    setLoadingList(true);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const res = await fetch(`/api/admin/issue-pro-license${qs}`);
      if (res.ok) {
        const data = await res.json();
        setRows(Array.isArray(data.licenses) ? data.licenses : []);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  async function handleIssue(e: React.FormEvent) {
    e.preventDefault();
    setIssuing(true);
    setError("");
    setFreshToken("");
    try {
      const res = await fetch("/api/admin/issue-pro-license", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          holderName: holderName.trim(),
          note: note.trim(),
          maxStores: maxStores.trim() ? Number(maxStores) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo emitir la licencia Pro.");
      }
      setFreshToken(data.token || "");
      setEmail("");
      setHolderName("");
      setNote("");
      setMaxStores("");
      await loadLedger(search);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error emitiendo licencia Pro.",
      );
    } finally {
      setIssuing(false);
    }
  }

  async function copyToken(id: string, token: string) {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className="space-y-5 border-t border-slate-200 pt-5">
      <form onSubmit={handleIssue} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900">
            Emisor y Registro de Licencias Pro (Vendor)
          </h3>
          <span className="rounded bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
            Ed25519 Activo · Webhook pro_license.issued
          </span>
        </div>
        <p className="text-xs text-slate-500">
          Cada token emitido aquí o vendido automáticamente con{" "}
          <strong>+ PayFlan Pro (Ed25519)</strong> queda guardado en este
          registro cifrado y dispara el webhook{" "}
          <code className="font-mono text-[11px]">pro_license.issued</code>{" "}
          para sincronizar con tu panel externo.
        </p>

        <div className="grid gap-2 sm:grid-cols-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="cliente@empresa.com"
            className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <input
            type="number"
            min="1"
            value={maxStores}
            onChange={(e) => setMaxStores(e.target.value)}
            placeholder="Tiendas (∞)"
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <input
            type="text"
            maxLength={100}
            value={holderName}
            onChange={(e) => setHolderName(e.target.value)}
            placeholder="Nombre / Empresa (opcional)"
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <input
            type="text"
            maxLength={240}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nota (ej. Transferencia BI, cortesía...)"
            className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
        </div>

        <button
          type="submit"
          disabled={issuing}
          className="btn-primary rounded-lg px-4 py-2 text-xs font-medium text-white shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 disabled:opacity-60"
        >
          {issuing ? "Firmando..." : "Emitir nueva licencia Pro"}
        </button>

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        {freshToken && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-emerald-900">
                Token Pro firmado (entrégalo a tu cliente):
              </p>
              <button
                type="button"
                onClick={() => copyToken("fresh", freshToken)}
                className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                {copiedId === "fresh" ? "✓ Copiado" : "Copiar"}
              </button>
            </div>
            <p className="mt-1 select-all break-all font-mono text-[11px] text-emerald-950">
              {freshToken}
            </p>
          </div>
        )}
      </form>

      {/* Issued Ledger History */}
      <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-slate-900">
              Historial de tokens Pro emitidos ({rows.length})
            </p>
            <p className="text-[11px] text-slate-500">
              Incluye emisiones manuales y ventas automáticas del checkout.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                void loadLedger(e.target.value);
              }}
              placeholder="Buscar correo o nota..."
              className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] sm:w-48"
            />
            <a
              href="/api/admin/issue-pro-license?format=csv"
              className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              Exportar CSV ↓
            </a>
          </div>
        </div>

        {loadingList ? (
          <p className="py-4 text-center text-xs text-slate-400">
            Cargando registro...
          </p>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            Aún no hay tokens Pro registrados en el historial.
          </p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {rows.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">
                      {row.holderEmail}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        row.source === "checkout"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-sky-50 text-sky-700"
                      }`}
                    >
                      {row.source === "checkout" ? "Checkout" : "Manual"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    <span className="font-mono">{row.licenseKey}</span>
                    {row.holderName ? ` · ${row.holderName}` : ""}
                    {row.note ? ` · ${row.note}` : ""}
                    {" · "}
                    {new Date(row.createdAt).toLocaleDateString("es-GT")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyToken(row.id, row.token)}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-300 hover:text-teal-800"
                >
                  {copiedId === row.id ? "✓ Copiado" : "Copiar token"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
