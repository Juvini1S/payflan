"use client";

import { useEffect, useRef, useState } from "react";

interface RecurrentePostMessage {
  type?: string;
  checkoutId?: string;
  notice?: string;
  error?: string;
}

export function RecurrenteEmbeddedCheckout(props: {
  orderId: string;
  checkoutUrl: string;
  storeName: string;
  inline?: boolean;
  onSuccess: (redirectUrl: string) => void;
  onCancel?: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const onSuccessRef = useRef(props.onSuccess);
  onSuccessRef.current = props.onSuccess;

  const embedUrl = props.checkoutUrl.includes("embed=true")
    ? props.checkoutUrl
    : `${props.checkoutUrl}${props.checkoutUrl.includes("?") ? "&" : "?"}embed=true`;

  useEffect(() => {
    async function handleMessage(event: MessageEvent<RecurrentePostMessage>) {
      if (event.origin !== "https://app.recurrente.com") return;
      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "recurrente-plugin:payment-success") {
        setVerifying(true);
        setError("");
        try {
          const res = await fetch("/api/checkout/recurrente/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderId: props.orderId }),
          });
          const payload = (await res.json()) as {
            successUrl?: string;
            error?: string;
          };
          onSuccessRef.current(payload.successUrl || `/order/${props.orderId}`);
        } catch {
          onSuccessRef.current(`/order/${props.orderId}`);
        }
      } else if (data.type === "recurrente-plugin:payment-failed") {
        setError(
          data.notice ||
            data.error ||
            "El pago fue rechazado. Puedes intentar con otra tarjeta.",
        );
      } else if (data.type === "recurrente-plugin:payment-in-progress") {
        setNotice(
          "Tu transferencia está en proceso. Te avisaremos en cuanto se confirme.",
        );
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [props.orderId]);

  return (
    <div
      className={
        props.inline
          ? "overflow-hidden rounded-xl border border-slate-200/80 bg-white"
          : "overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      }
    >
      {!props.inline && (
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
              {props.storeName} · Pago seguro
            </p>
            <p className="text-[11px] text-slate-500">
              Sin salir de esta página · Protegido PCI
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

      {verifying && (
        <div className="bg-emerald-50 px-5 py-4 text-sm font-medium text-emerald-800">
          ¡Pago recibido! Confirmando tu orden y generando tu entrega...
        </div>
      )}

      {notice && (
        <div className="bg-amber-50 px-5 py-3 text-xs font-medium text-amber-800">
          {notice}
        </div>
      )}

      {error && (
        <div className="bg-red-50 px-5 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="relative min-h-[680px] bg-white">
        {!loaded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white p-8 text-sm text-slate-500">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
            <span>Cargando formulario seguro de pago...</span>
          </div>
        )}
        <iframe
          src={embedUrl}
          title="Pago seguro"
          allow="payment *"
          onLoad={() => setLoaded(true)}
          className="h-[740px] w-full border-0"
        />
      </div>
    </div>
  );
}
