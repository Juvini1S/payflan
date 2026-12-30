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

const EVENT_LABELS_ES: Record<string, string> = {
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

const EVENT_LABELS_EN: Record<string, string> = {
  login_failed: "Failed login",
  login_succeeded: "Successful login",
  password_reset_requested: "Reset requested",
  password_reset_completed: "Password updated",
  csrf_blocked: "CSRF blocked",
  cors_blocked: "CORS blocked",
  rate_limit_exceeded: "Rate limit (429)",
  webhook_sig_failed: "Invalid webhook signature",
  payment_mismatch: "Payment mismatch",
  upload_rejected: "File rejected",
  unauthorized_access: "Unauthorized access",
  portal_blocked: "Portal blocked",
};

export function SecurityAuditPanel(props: {
  locale?: "es" | "en";
  isPro: boolean;
  onGoToPro: () => void;
}) {
  const isEs = props.locale === "es";
  const eventLabels = isEs ? EVENT_LABELS_ES : EVENT_LABELS_EN;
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
        throw new Error(
          data.error ||
            (isEs
              ? "No se pudo cargar la auditoría."
              : "Could not load security audit."),
        );
      }
      if (data.summary) setSummary(data.summary);
      setEvents(data.events ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isEs
            ? "Error cargando eventos."
            : "Error loading events.",
      );
    } finally {
      setLoading(false);
    }
  }, [severityFilter, isEs]);

  useEffect(() => {
    void fetchEvents();
  }, [fetchEvents]);

  async function handleClear() {
    if (
      !window.confirm(
        isEs
          ? "¿Limpiar todo el historial de eventos de seguridad?"
          : "Clear the entire security event history?",
      )
    ) {
      return;
    }
    setClearing(true);
    try {
      const res = await fetch("/api/admin/security-events", {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          data.error ||
            (isEs
              ? "No se pudo limpiar el historial."
              : "Could not clear history."),
        );
      }
      await fetchEvents();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isEs
            ? "Error al limpiar."
            : "Error clearing history.",
      );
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
              {isEs ? "Seguridad & Auditoría en vivo" : "Live Security & Audit"}
            </h2>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-200/80">
              PRO
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEs
              ? "Monitorea inicios de sesión, bloqueos CSRF/rate limit, firmas de webhooks rechazadas y discrepancias de pago sin entrar por SSH."
              : "Monitor sign-ins, CSRF/rate-limit blocks, rejected webhook signatures, and payment mismatches without SSH access."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchEvents()}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {loading
              ? isEs
                ? "Actualizando..."
                : "Refreshing..."
              : isEs
                ? "Actualizar"
                : "Refresh"}
          </button>
          {props.isPro && events.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={clearing}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100/90 disabled:opacity-50"
            >
              {clearing
                ? isEs
                  ? "Limpiando..."
                  : "Clearing..."
                : isEs
                  ? "Limpiar historial"
                  : "Clear history"}
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-slate-500">
            {isEs ? "Eventos registrados" : "Recorded events"}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
            {summary.total}
          </p>
        </div>
        <div className="rounded-2xl border border-rose-200/80 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-rose-600">
            {isEs ? "Alertas críticas" : "Critical alerts"}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-rose-700 tabular-nums">
            {summary.critical}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-300/80 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-amber-700">
            {isEs ? "Advertencias" : "Warnings"}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-amber-800 tabular-nums">
            {summary.warning}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-slate-500">
            {isEs ? "Logins fallidos (24h)" : "Failed logins (24h)"}
          </p>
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
            {isEs ? "FUNCIONALIDAD PAYFLAN PRO" : "PAYFLAN PRO FEATURE"}
          </p>
          <h3 className="mt-2 text-base font-bold text-slate-950">
            {isEs
              ? "Activa PayFlan Pro para inspeccionar el registro completo de eventos"
              : "Activate PayFlan Pro to inspect the full event log"}
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-5 text-slate-600">
            {isEs
              ? "Todas las protecciones (CSRF, rate limiting, firmas HMAC y validación de archivos) ya están activas protegiendo tu servidor. Con Pro puedes inspeccionar cada IP, ruta y detalle desde este visor."
              : "All protections (CSRF, rate limiting, HMAC signatures, and file validation) are already active on your server. With Pro you can inspect every IP, route, and detail from this viewer."}
          </p>
          <button
            type="button"
            onClick={props.onGoToPro}
            className="btn-primary mt-4 rounded-lg px-4 py-2 text-xs font-semibold transition"
          >
            {isEs ? "Activar PayFlan Pro →" : "Activate PayFlan Pro →"}
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          {/* Severity Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {[
                ["all", isEs ? "Todos" : "All"],
                ["critical", isEs ? "Críticos" : "Critical"],
                ["warning", isEs ? "Advertencias" : "Warnings"],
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
              {isEs
                ? `Mostrando los últimos ${events.length} eventos`
                : `Showing last ${events.length} events`}
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {isEs
                ? "Cargando registro de seguridad..."
                : "Loading security log..."}
            </div>
          ) : events.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {isEs
                ? "Sin eventos de seguridad registrados con este filtro. ¡Todo limpio! 🛡️"
                : "No security events recorded for this filter. All clear! 🛡️"}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3 font-semibold">
                      {isEs ? "Fecha" : "Date"}
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      {isEs ? "Severidad" : "Severity"}
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      {isEs ? "Evento" : "Event"}
                    </th>
                    <th className="px-4 py-3 font-semibold">IP</th>
                    <th className="px-4 py-3 font-semibold">
                      {isEs ? "Ruta / Detalle" : "Path / Detail"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-500">
                        {new Date(ev.createdAt).toLocaleString(
                          isEs ? "es-GT" : "en-US",
                          {
                            month: "short",
                            day: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          },
                        )}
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
                        {eventLabels[ev.event] || ev.event}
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
