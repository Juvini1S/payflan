"use client";

import { useEffect, useMemo, useState } from "react";

function buildWhopEmbedUrl(params: {
  checkoutUrl: string;
  sessionId: string;
  planId?: string;
  mode: "sandbox" | "live";
  theme: "light" | "dark";
  customerEmail?: string;
}): string {
  const origin =
    params.mode === "sandbox" ? "https://sandbox.whop.com" : "https://whop.com";

  // Prefer the exact plan_... returned in checkout_configurations.variant.id
  const planId =
    params.planId?.trim() ||
    params.checkoutUrl.match(/plan_[A-Za-z0-9]+/)?.[0] ||
    "";

  const targetPath = planId
    ? `/embedded/checkout/${encodeURIComponent(planId)}/`
    : `/embedded/checkout/${encodeURIComponent(params.sessionId)}/`;

  const url = new URL(targetPath, origin);
  if (params.sessionId) {
    url.searchParams.set("session", params.sessionId);
  }
  url.searchParams.set("theme", params.theme);
  if (params.customerEmail) {
    url.searchParams.set("email", params.customerEmail);
  }
  return url.toString();
}

export function WhopEmbeddedCheckout(props: {
  orderId: string;
  sessionId: string;
  planId?: string;
  checkoutUrl: string;
  mode: "sandbox" | "live";
  storeName: string;
  customerEmail?: string;
  onCancel: () => void;
}) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const syncTheme = () => {
      setTheme(
        document.documentElement.classList.contains("dark") ? "dark" : "light",
      );
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  const embedUrl = useMemo(
    () =>
      buildWhopEmbedUrl({
        checkoutUrl: props.checkoutUrl,
        sessionId: props.sessionId,
        planId: props.planId,
        mode: props.mode,
        theme,
        customerEmail: props.customerEmail,
      }),
    [
      props.checkoutUrl,
      props.sessionId,
      props.planId,
      props.mode,
      theme,
      props.customerEmail,
    ],
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
            {props.storeName} · Pago seguro (Whop)
          </p>
          <p className="text-[11px] text-slate-500">
            Sin salir de esta página · Protegido PCI
            {props.mode === "sandbox" ? " · Modo Sandbox" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={props.onCancel}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Cambiar método
        </button>
      </div>

      <div className="relative min-h-[640px]">
        {!loaded && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/90 p-8 text-sm text-slate-500">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
            <span>Cargando checkout embebido de Whop...</span>
          </div>
        )}
        <iframe
          key={embedUrl}
          src={embedUrl}
          title="Pago seguro Whop"
          allow="payment *"
          onLoad={() => setLoaded(true)}
          className="h-[680px] w-full border-0"
        />
      </div>

      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[11px] text-slate-500">
        <span>¿Prefieres abrir el pago en pantalla completa?</span>
        <a
          href={props.checkoutUrl}
          className="font-semibold text-teal-700 hover:underline"
        >
          Abrir checkout seguro →
        </a>
      </div>
    </div>
  );
}
