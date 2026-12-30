"use client";

export interface SetupRuntimeDiagnostic {
  key: string;
  label: string;
  configured: boolean;
  required: boolean;
  detail: string;
}

export interface SetupChecklistStep {
  id: string;
  group: "store" | "payments" | "testing";
  title: string;
  description: string;
  done: boolean;
  required: boolean;
  actionLabel?: string;
  targetTab?: string;
}

export function SetupChecklistPanel(props: {
  locale?: "es" | "en";
  storeName: string;
  steps: SetupChecklistStep[];
  diagnostics: SetupRuntimeDiagnostic[];
  onNavigateTab: (tab: string) => void;
  onLaunchWizard?: () => void;
}) {
  const isEs = props.locale === "es";
  const requiredSteps = props.steps.filter((s) => s.required);
  const completedRequired = requiredSteps.filter((s) => s.done).length;
  const pct =
    requiredSteps.length > 0
      ? Math.round((completedRequired / requiredSteps.length) * 100)
      : 100;

  const groups: Array<{
    id: "store" | "payments" | "testing";
    title: string;
    subtitle: string;
  }> = [
    {
      id: "store",
      title: isEs ? "1. Tu tienda y catálogo" : "1. Your store & catalog",
      subtitle: isEs
        ? "Identidad visual y productos listos para cobrar"
        : "Brand identity and products ready to sell",
    },
    {
      id: "payments",
      title: isEs ? "2. Pasarelas de pago" : "2. Payment gateways",
      subtitle: isEs
        ? "Conexión PCI-free para recibir fondos directo a tu cuenta"
        : "PCI-free connection to receive funds directly to your account",
    },
    {
      id: "testing",
      title: isEs ? "3. Verificación y entregas" : "3. Verification & delivery",
      subtitle: isEs
        ? "Confirma que el flujo completo funciona antes de lanzar"
        : "Confirm the full flow works smoothly before launching",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Progress Overview Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              {isEs ? "Puesta en marcha" : "Getting started"} · {props.storeName}
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">
              {pct === 100
                ? isEs
                  ? "¡Tu instancia está lista para vender!"
                  : "Your instance is ready to sell!"
                : isEs
                  ? "Completa los pasos esenciales de tu tienda"
                  : "Complete the essential setup steps for your store"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {isEs
                ? `${completedRequired} de ${requiredSteps.length} pasos requeridos completados (${pct}%).`
                : `${completedRequired} of ${requiredSteps.length} required steps completed (${pct}%).`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {props.onLaunchWizard && (
              <button
                type="button"
                onClick={props.onLaunchWizard}
                className="btn-primary rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:brightness-105"
              >
                {isEs ? "⚡ Asistente de 2 min" : "⚡ 2-min Setup Wizard"}
              </button>
            )}
            <span
              className={`rounded-full px-3.5 py-1.5 text-sm font-extrabold tabular-nums ${
                pct === 100
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
              }`}
            >
              {pct}%
            </span>
          </div>
        </div>
        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Grouped Checklist */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          {groups.map((group) => {
            const groupSteps = props.steps.filter((s) => s.group === group.id);
            if (groupSteps.length === 0) return null;
            return (
              <section
                key={group.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              >
                <h3 className="text-sm font-bold text-slate-900">
                  {group.title}
                </h3>
                <p className="text-xs text-slate-500">{group.subtitle}</p>
                <div className="mt-4 space-y-2.5">
                  {groupSteps.map((step) => (
                    <div
                      key={step.id}
                      className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-3 transition ${
                        step.done
                          ? "border-emerald-200/70 bg-emerald-50/40"
                          : "border-slate-200/80 bg-slate-50/50"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                            step.done
                              ? "bg-emerald-600 text-white"
                              : "border border-slate-300 bg-white text-slate-400"
                          }`}
                        >
                          {step.done ? "✓" : "•"}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {step.title}
                            {!step.required && (
                              <span className="ml-1.5 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-zinc-700/90 dark:text-zinc-200">
                                {isEs ? "Opcional" : "Optional"}
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {step.description}
                          </p>
                        </div>
                      </div>
                      {!step.done && step.targetTab && step.actionLabel && (
                        <button
                          type="button"
                          onClick={() => props.onNavigateTab(step.targetTab!)}
                          className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                        >
                          {step.actionLabel}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* Live Self-Hosted Runtime Diagnostics */}
        <section className="h-fit rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isEs
                  ? "Diagnóstico del servidor (Self-Hosted)"
                  : "Server Diagnostics (Self-Hosted)"}
              </h3>
              <p className="text-xs text-slate-500">
                {isEs
                  ? "Estado en tiempo real de tus variables de entorno (nunca expone secretos)."
                  : "Real-time status of your environment variables (never exposes secrets)."}
              </p>
            </div>
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {props.diagnostics.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-slate-800">
                    {item.key}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {item.label} · {item.detail}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    item.configured
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
                      : item.required
                        ? "bg-red-50 text-red-700 ring-1 ring-red-200/80"
                        : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {item.configured
                    ? isEs
                      ? "Configurado"
                      : "Configured"
                    : item.required
                      ? isEs
                        ? "Falta"
                        : "Missing"
                      : isEs
                        ? "Opcional"
                        : "Optional"}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
