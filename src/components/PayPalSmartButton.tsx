"use client";

import { useEffect, useRef, useState } from "react";

interface PayPalButtonsInstance {
  render: (container: HTMLElement) => Promise<void>;
  close?: () => Promise<void>;
}

interface PayPalNamespace {
  Buttons: (options: {
    style?: Record<string, string>;
    createOrder: () => Promise<string>;
    onApprove: (data: { orderID: string }) => Promise<void>;
    onError?: (err: unknown) => void;
  }) => PayPalButtonsInstance;
}

declare global {
  interface Window {
    paypal?: PayPalNamespace;
  }
}

export function PayPalSmartButton(props: {
  clientId: string;
  currency: string;
  disabled?: boolean;
  onCreateOrder: () => Promise<{ orderId: string; paypalOrderId: string }>;
  onCaptured: (successUrl: string) => void;
  onError: (message: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const internalOrderIdRef = useRef<string>("");
  const [sdkReady, setSdkReady] = useState(false);

  const onCreateRef = useRef(props.onCreateOrder);
  const onCapturedRef = useRef(props.onCaptured);
  const onErrorRef = useRef(props.onError);
  onCreateRef.current = props.onCreateOrder;
  onCapturedRef.current = props.onCaptured;
  onErrorRef.current = props.onError;

  useEffect(() => {
    const scriptId = `paypal-sdk-${props.clientId}-${props.currency}`;
    let existing = document.getElementById(scriptId) as HTMLScriptElement | null;

    if (window.paypal && existing) {
      setSdkReady(true);
      return;
    }

    if (!existing) {
      existing = document.createElement("script");
      existing.id = scriptId;
      existing.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(props.clientId)}&currency=${encodeURIComponent(props.currency.toUpperCase())}&intent=capture`;
      existing.async = true;
      existing.onload = () => setSdkReady(true);
      existing.onerror = () =>
        onErrorRef.current("No se pudo cargar el SDK de PayPal.");
      document.body.appendChild(existing);
    } else {
      existing.addEventListener("load", () => setSdkReady(true), { once: true });
    }
  }, [props.clientId, props.currency]);

  useEffect(() => {
    if (!sdkReady || !window.paypal || !containerRef.current) return;
    const container = containerRef.current;
    container.innerHTML = "";

    const buttons = window.paypal.Buttons({
      style: {
        layout: "vertical",
        shape: "rect",
        label: "paypal",
        height: "44",
      },
      async createOrder() {
        const created = await onCreateRef.current();
        internalOrderIdRef.current = created.orderId;
        return created.paypalOrderId;
      },
      async onApprove(data) {
        const res = await fetch("/api/checkout/paypal/capture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: internalOrderIdRef.current,
            paypalOrderId: data.orderID,
          }),
        });
        const payload = (await res.json()) as {
          error?: string;
          successUrl?: string;
        };
        if (!res.ok || !payload.successUrl) {
          throw new Error(payload.error || "No se pudo capturar el pago PayPal.");
        }
        onCapturedRef.current(payload.successUrl);
      },
      onError(err) {
        onErrorRef.current(
          err instanceof Error
            ? err.message
            : "Error procesando pago con PayPal.",
        );
      },
    });

    void buttons.render(container);
    return () => {
      if (buttons.close) void buttons.close();
    };
  }, [sdkReady, props.clientId, props.currency]);

  return (
    <div className={props.disabled ? "pointer-events-none opacity-60" : ""}>
      <div ref={containerRef} />
      {!sdkReady && (
        <div className="h-11 animate-pulse rounded-xl bg-amber-100/70" />
      )}
    </div>
  );
}
