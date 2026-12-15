"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    WhopCheckout?: {
      mount?: () => void;
    };
  }
}

export function WhopEmbeddedCheckout(props: {
  orderId: string;
  sessionId: string;
  checkoutUrl: string;
  mode: "sandbox" | "live";
  storeName: string;
  customerEmail?: string;
  onCancel: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [ready, setReady] = useState(false);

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

  useEffect(() => {
    const scriptId = "whop-checkout-loader-script";
    const existing = document.getElementById(scriptId);
    if (existing) {
      existing.remove();
    }

    const script = document.createElement("script");
    script.id = scriptId;
    script.src = "https://js.whop.com/static/checkout/loader.js";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      setReady(true);
      try {
        window.WhopCheckout?.mount?.();
      } catch {
        // Loader auto-mounts declarative data-whop-checkout-session nodes
      }
    };
    document.body.appendChild(script);

    const timer = window.setTimeout(() => setReady(true), 2500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [props.sessionId, theme]);

  const returnUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/order/${props.orderId}?status=success`
      : `/order/${props.orderId}?status=success`;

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

      <div className="relative min-h-[540px] p-4">
        {!ready && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/90 p-8 text-sm text-slate-500">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
            <span>Cargando checkout embebido de Whop...</span>
          </div>
        )}
        <div
          ref={containerRef}
          key={`${props.sessionId}-${theme}`}
          data-whop-checkout-session={props.sessionId}
          data-whop-checkout-theme={theme}
          data-whop-checkout-environment={
            props.mode === "sandbox" ? "sandbox" : "production"
          }
          data-whop-checkout-return-url={returnUrl}
          {...(props.customerEmail
            ? { "data-whop-checkout-email": props.customerEmail }
            : {})}
          className="min-h-[500px] w-full"
        />
      </div>

      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[11px] text-slate-500">
        <span>¿Tu navegador bloquea el formulario embebido?</span>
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
