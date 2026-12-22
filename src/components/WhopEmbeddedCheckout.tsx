"use client";

import { useEffect, useMemo, useState } from "react";
import { loadWhop } from "@whop/elements";
import {
  Checkout,
  CheckoutElement,
  WhopElements,
} from "@whop/elements-react";
import type { AppLocale } from "@/lib/i18n";

const whopLoaderPromise = typeof window !== "undefined" ? loadWhop() : null;

export function WhopEmbeddedCheckout(props: {
  orderId: string;
  sessionId: string;
  planId?: string;
  checkoutUrl: string;
  mode: "sandbox" | "live";
  storeName: string;
  customerEmail?: string;
  locale?: AppLocale;
  inline?: boolean;
  onSuccess?: (redirectUrl: string) => void;
  onCancel?: () => void;
}) {
  const isEs = props.locale === "es";
  const whopLocale = isEs ? "es" : "en";
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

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

  const returnUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return `/order/${props.orderId}?status=success`;
    }
    return `${window.location.origin}/order/${props.orderId}?status=success`;
  }, [props.orderId]);

  return (
    <div
      className={
        props.inline
          ? "overflow-hidden"
          : "overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      }
    >
      {!props.inline && (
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
          {props.onCancel && (
            <button
              type="button"
              onClick={props.onCancel}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ← Cambiar método
            </button>
          )}
        </div>
      )}

      {loadError && (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          {loadError}
        </div>
      )}

      <div className={props.inline ? "relative min-h-[340px]" : "relative min-h-[420px] p-4"}>
        {loading && !loadError && (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-xs text-slate-500">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-amber-500" />
            <span>
              {isEs
                ? "Cargando formulario seguro de Whop..."
                : "Loading secure Whop checkout..."}
            </span>
          </div>
        )}

        <WhopElements
          elements={whopLoaderPromise}
          environment={props.mode === "sandbox" ? "sandbox" : "production"}
          locale={whopLocale}
          appearance={{
            theme: {
              appearance: theme,
              accentColor: "jade",
              grayColor: "slate",
            },
          }}
          onLoadError={(err) => {
            setLoading(false);
            setLoadError(
              err.message ||
                (isEs
                  ? "No se pudo cargar el formulario embebido de Whop."
                  : "Could not load Whop embedded checkout."),
            );
          }}
        >
          <Checkout
            key={props.sessionId}
            checkoutConfiguration={props.sessionId}
            returnUrl={returnUrl}
            onLoadingChange={(isLoading) => setLoading(isLoading)}
            onComplete={(payload) => {
              if (payload.result === "payment" && props.onSuccess) {
                const payParam = payload.paymentId
                  ? `&payment=${encodeURIComponent(payload.paymentId)}`
                  : "";
                props.onSuccess(`/order/${props.orderId}?status=success${payParam}`);
              }
            }}
          >
            <CheckoutElement
              buyerEmail={props.customerEmail || ""}
              className="w-full"
            />
          </Checkout>
        </WhopElements>
      </div>

      <div
        className={
          props.inline
            ? "mt-2 flex items-center justify-between pt-2 text-[11px] text-slate-400"
            : "flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[11px] text-slate-500"
        }
      >
        <span>
          {isEs
            ? "¿Problemas con el formulario?"
            : "Having trouble with the form?"}
        </span>
        <a
          href={props.checkoutUrl}
          className="font-semibold text-amber-700 hover:underline"
        >
          {isEs ? "Abrir en pantalla completa →" : "Open full-screen checkout →"}
        </a>
      </div>
    </div>
  );
}
