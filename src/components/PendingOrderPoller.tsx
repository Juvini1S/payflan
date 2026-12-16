"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function PendingOrderPoller(props: {
  orderId: string;
  retryHref: string;
  refreshHref: string;
  hasLicense?: boolean;
}) {
  const router = useRouter();
  const [attempts, setAttempts] = useState(0);
  const maxAutoAttempts = 7; // ~14 seconds of smooth auto-polling
  const isPolling = attempts < maxAutoAttempts;

  useEffect(() => {
    if (!isPolling) return;
    const timer = window.setTimeout(() => {
      router.refresh();
      setAttempts((n) => n + 1);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [attempts, isPolling, router]);

  if (isPolling) {
    return (
      <div className="mt-5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-5 text-center dark:border-emerald-500/30 dark:bg-emerald-500/10">
        <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-xs dark:bg-zinc-900">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-600" />
        </div>
        <p className="mt-3 text-sm font-semibold text-emerald-950 dark:text-emerald-200">
          Confirmando tu pago{props.hasLicense ? " y generando tu licencia..." : "..."}
        </p>
        <p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-300/80">
          Esto solo toma unos segundos. No cierres esta ventana.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <p className="font-semibold">
        Esta orden aún está pendiente de confirmación de pago.
      </p>
      <p className="mt-1 text-amber-800 dark:text-amber-300/90">
        Si ya pagaste, espera unos segundos y verifica de nuevo. Si el pago fue cancelado o rechazado, puedes iniciar un nuevo intento seguro.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setAttempts(0);
            router.refresh();
          }}
          className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-50 dark:border-amber-500/40 dark:bg-zinc-900 dark:text-amber-200"
        >
          ↻ Verificar estado
        </button>
        <Link
          href={props.retryHref}
          className="btn-primary rounded-lg px-3.5 py-1.5 font-semibold"
        >
          Reintentar pago →
        </Link>
      </div>
    </div>
  );
}
