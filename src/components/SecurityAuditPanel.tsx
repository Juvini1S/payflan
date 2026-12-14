"use client";

import { useCallback, useEffect, useState } from "react";

interface SecurityEventRow {
  id: string;
  event: string;
  severity: "info" | "warning" | "critical";
  ip: string;
  path: string | null;
  detail: string | null;
  metaJson: string;
  createdAt: string;
}

interface SecuritySummary {
  total: number;
  critical: number;
  warning: number;
  failedLogins24h: number;
}

const EVENT_LABELS: Record<string, string> = {
  login_failed: "Login fallido",
  login_succeeded: "Login exitoso",
  password_reset_requested: "Reset solicitado",
  password_reset_completed: "Clave actualizada",
  csrf_blocked: "CSRF bloqueado",
  cors_blocked: "CORS bloqueado",
  rate_limit_exceeded: "Rate limit (429)",
  webhook_sig_failed: "Firma webhook inválida",
  payment_mismatch: "Discrepancia de pago",
  upload_rejected: "Archivo rechazado",
  unauthorized_access: "Acceso no autorizado",
  portal_blocked: "Portal bloqueado",
};

export function SecurityAuditPanel(props: {
  isPro: boolean;
  onGoToPro: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [summary, setSummary] = useState<SecuritySummary>({
    total: 0,
    critical: 0,
    warning: 0,
    failedLogins24h: 0,
  });
  const [events, setEvents] = useState<SecurityEventRow[]>([]);
  const [error, setError] = useState("");

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs =
        severityFilter !== "all"
          ? `?severity=${encodeURIComponent(severityFilter)}&limit=100`
          : "?limit=100";
      const res = await fetch(`/api/admin/security-events${qs}`);
      const data = (await res.json()) as {
        error?: string;
        summary?: SecuritySummary;
        events?: SecurityEventRow[];
      };
      if (!res.ok) {
        throw new Error(data.error || "No se pudo cargar la auditoría.");
      }
      if (data.summary) setSummary(data.summary);
      setEvents(data.events ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando eventos.");
    } finally {
      setLoading(false);
    }
  }, [severityFilter]);

  useEffect(() => {
    void fetchEvents();
  }, [fetchEvents]);

  async function handleClear() {
    if (!window.confirm("¿Limpiar todo el historial de eventos de seguridad?")) {
      return;
    }
    setClearing(true);
    try {
      const res = await fetch("/api/admin/security-events", {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "No se pudo limpiar el historial.");
      }
      await fetchEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al limpiar.");
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-950">
              Seguridad &amp; Auditoría en vivo
            </h2>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-200/80">
              PRO
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Monitorea inicios de sesión, bloqueos CSRF/rate limit, firmas de
            webhooks rechazadas y discrepancias de pago sin entrar por SSH.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchEvents()}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {loading ? "Actualizando..." : "Actualizar"}
          </button>
          {props.isPro && events.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={clearing}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100/90 disabled:opacity-50"
            >
              {clearing ? "Limpiando..." : "Limpiar historial"}
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-slate-500">Eventos registrados</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
            {summary.total}
          </p>
        </div>
        <div className="rounded-2xl border border-rose-200/80 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-rose-600">Alertas críticas</p>
          <p className="mt-1 text-2xl font-extrabold text-rose-700 tabular-nums">
            {summary.critical}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-300/80 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-amber-700">Advertencias</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-800 tabular-nums">
            {summary.warning}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-slate-500">Logins fallidos (24h)</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
            {summary.failedLogins24h}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {!props.isPro ? (
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-6 text-center">
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            FUNCIONALIDAD PAYMENTS PRO
          </p>
          <h3 className="mt-2 text-base font-bold text-slate-950">
            Activa Payments Pro para inspeccionar el registro completo de eventos
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-5 text-slate-600">
            Todas las protecciones (CSRF, rate limiting, firmas HMAC y validación
            de archivos) ya están activas protegiendo tu servidor. Con Pro puedes
            inspeccionar cada IP, ruta y detalle desde este visor.
          </p>
          <button
            type="button"
            onClick={props.onGoToPro}
            className="btn-primary mt-4 rounded-lg px-4 py-2 text-xs font-semibold transition"
          >
            Activar Payments Pro →
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          {/* Severity Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {[
                ["all", "Todos"],
                ["critical", "Críticos"],
                ["warning", "Advertencias"],
                ["info", "Info"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSeverityFilter(id)}
                  className={`rounded-lg px-3 py-1 transition ${
                    severityFilter === id
                      ? "btn-primary"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-400">
              Mostrando los últimos {events.length} eventos
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Cargando registro de seguridad...
            </div>
          ) : events.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Sin eventos de seguridad registrados con este filtro. ¡Todo limpio! 🛡️
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3 font-semibold">Fecha</th>
                    <th className="px-4 py-3 font-semibold">Severidad</th>
                    <th className="px-4 py-3 font-semibold">Evento</th>
                    <th className="px-4 py-3 font-semibold">IP</th>
                    <th className="px-4 py-3 font-semibold">Ruta / Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-500">
                        {new Date(ev.createdAt).toLocaleString("es-GT", {
                          month: "short",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            ev.severity === "critical"
                              ? "bg-rose-50 text-rose-700"
                              : ev.severity === "warning"
                                ? "bg-amber-50 text-amber-800"
                                : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {ev.severity}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                        {EVENT_LABELS[ev.event] || ev.event}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-600">
                        {ev.ip}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {ev.path && (
                          <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                            {ev.path}
                          </span>
                        )}
                        <span>{ev.detail || "—"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
