"use client";

import { useEffect, useRef, useState } from "react";

interface PayPalClickActions {
  resolve: () => Promise<void>;
  reject: () => Promise<void>;
}

interface PayPalButtonsInstance {
  isEligible?: () => boolean;
  render: (container: HTMLElement) => Promise<void>;
  close?: () => Promise<void>;
}

interface PayPalNamespace {
  Buttons?: (options: {
    style?: {
      layout?: "vertical" | "horizontal";
      color?: "gold" | "blue" | "silver" | "white" | "black";
      shape?: "rect" | "pill" | "sharp";
      label?: "paypal" | "checkout" | "buynow" | "pay";
      height?: number;
    };
    onClick?: (
      data: Record<string, unknown>,
      actions: PayPalClickActions,
    ) => Promise<void> | void;
    createOrder: () => Promise<string>;
    onApprove: (data: { orderID: string }) => Promise<void>;
    onCancel?: () => void;
    onError?: (err: unknown) => void;
  }) => PayPalButtonsInstance;
}

function getPayPalNamespace(namespace: string): PayPalNamespace | undefined {
  return (window as unknown as Record<string, PayPalNamespace | undefined>)[
    namespace
  ];
}

export function PayPalSmartButton(props: {
  clientId: string;
  currency: string;
  disabled?: boolean;
  busy?: boolean;
  isSandbox?: boolean;
  onBeforeOpen?: () => boolean;
  onCreateOrder: () => Promise<{ orderId: string; paypalOrderId: string }>;
  onCaptured: (successUrl: string) => void;
  onError: (message: string) => void;
  onFallbackClick?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const internalOrderIdRef = useRef<string>("");
  const [sdkState, setSdkState] = useState<"loading" | "ready" | "fallback">(
    "loading",
  );
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : false,
  );

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    function onThemeChange(event: Event) {
      const custom = event as CustomEvent<{ dark?: boolean }>;
      if (typeof custom.detail?.dark === "boolean") {
        setIsDark(custom.detail.dark);
      } else {
        setIsDark(document.documentElement.classList.contains("dark"));
      }
    }
    window.addEventListener("payments-theme-change", onThemeChange);
    return () =>
      window.removeEventListener("payments-theme-change", onThemeChange);
  }, []);

  const normalizedCurrency = props.currency.trim().toUpperCase() || "USD";
  const safeCurrencyCode = normalizedCurrency.replace(/[^A-Z]/g, "") || "USD";
  const namespace = `paypalSdk_${safeCurrencyCode}`;

  const onBeforeOpenRef = useRef(props.onBeforeOpen);
  const onCreateRef = useRef(props.onCreateOrder);
  const onCapturedRef = useRef(props.onCaptured);
  const onErrorRef = useRef(props.onError);
  onBeforeOpenRef.current = props.onBeforeOpen;
  onCreateRef.current = props.onCreateOrder;
  onCapturedRef.current = props.onCaptured;
  onErrorRef.current = props.onError;

  useEffect(() => {
    let active = true;
    const cleanClientId = props.clientId.trim();
    if (!cleanClientId) {
      setSdkState("fallback");
      return;
    }

    const existingNs = getPayPalNamespace(namespace);
    const scriptId = `paypal-sdk-${safeCurrencyCode}`;
    let existing = document.getElementById(
      scriptId,
    ) as HTMLScriptElement | null;

    if (
      existingNs &&
      typeof existingNs.Buttons === "function" &&
      existing?.dataset.clientId === cleanClientId
    ) {
      setSdkState("ready");
      return;
    }

    // If a stale script exists with a different clientId, replace it cleanly
    if (existing && existing.dataset.clientId !== cleanClientId) {
      existing.remove();
      existing = null;
      delete (window as unknown as Record<string, unknown>)[namespace];
    }

    setSdkState("loading");

    const handleLoaded = () => {
      if (!active) return;
      const loadedNs = getPayPalNamespace(namespace);
      if (loadedNs && typeof loadedNs.Buttons === "function") {
        setSdkState("ready");
      } else {
        setSdkState("fallback");
      }
    };

    const handleFailed = () => {
      if (!active) return;
      setSdkState("fallback");
    };

    const timeoutId = window.setTimeout(() => {
      if (!active) return;
      const loadedNs = getPayPalNamespace(namespace);
      if (!loadedNs || typeof loadedNs.Buttons !== "function") {
        setSdkState("fallback");
      }
    }, 10_000);

    if (!existing) {
      existing = document.createElement("script");
      existing.id = scriptId;
      existing.dataset.namespace = namespace;
      existing.dataset.clientId = cleanClientId;
      existing.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(cleanClientId)}&currency=${encodeURIComponent(safeCurrencyCode)}&intent=capture&components=buttons`;
      existing.async = true;
      existing.addEventListener("load", handleLoaded, { once: true });
      existing.addEventListener("error", handleFailed, { once: true });
      document.body.appendChild(existing);
    } else {
      existing.addEventListener("load", handleLoaded, { once: true });
      existing.addEventListener("error", handleFailed, { once: true });
      // In case the script already finished loading before our listener attached
      const maybeReady = getPayPalNamespace(namespace);
      if (maybeReady && typeof maybeReady.Buttons === "function") {
        setSdkState("ready");
      }
    }

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      existing?.removeEventListener("load", handleLoaded);
      existing?.removeEventListener("error", handleFailed);
    };
  }, [props.clientId, safeCurrencyCode, namespace]);

  useEffect(() => {
    if (sdkState !== "ready" || !containerRef.current) return;
    const container = containerRef.current;
    const paypal = getPayPalNamespace(namespace);
    if (!paypal || typeof paypal.Buttons !== "function") {
      setSdkState("fallback");
      return;
    }

    let cancelled = false;
    let buttons: PayPalButtonsInstance | null = null;
    container.innerHTML = "";

    try {
      buttons = paypal.Buttons({
        style: {
          layout: "vertical",
          color: isDark ? "black" : "gold",
          shape: "rect",
          label: "paypal",
          height: 44,
        },
        onClick(_data, actions) {
          if (onBeforeOpenRef.current && !onBeforeOpenRef.current()) {
            return actions.reject();
          }
          return actions.resolve();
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
          const raw = await res.text();
          let payload: { error?: string; successUrl?: string } = {};
          try {
            payload = JSON.parse(raw);
          } catch {
            throw new Error(
              `Respuesta inesperada al capturar PayPal (HTTP ${res.status}).`,
            );
          }
          if (!res.ok || !payload.successUrl) {
            throw new Error(
              payload.error || "No se pudo capturar el pago PayPal.",
            );
          }
          onCapturedRef.current(payload.successUrl);
        },
        onError(err) {
          if (cancelled) return;
          const message =
            err instanceof Error && err.message
              ? err.message
              : "Error procesando pago con PayPal.";
          onErrorRef.current(message);
        },
      });

      if (buttons.isEligible && !buttons.isEligible()) {
        setSdkState("fallback");
        return;
      }

      void buttons.render(container).catch(() => {
        if (!cancelled) {
          setSdkState("fallback");
        }
      });
    } catch {
      setSdkState("fallback");
    }

    return () => {
      cancelled = true;
      try {
        const closeResult = buttons?.close?.();
        if (closeResult && typeof closeResult.catch === "function") {
          void closeResult.catch(() => {
            // Ignore close rejections when unmounting mid-render
          });
        }
      } catch {
        // Ignore synchronous close errors on unmount
      }
      if (container) {
        container.innerHTML = "";
      }
    };
  }, [sdkState, namespace, props.clientId, isDark]);

  if (sdkState === "fallback") {
    return (
      <button
        type="button"
        disabled={props.disabled}
        onClick={() => props.onFallbackClick?.()}
        className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold shadow-xs transition disabled:opacity-60 ${
          isDark
            ? "bg-zinc-900 text-white ring-1 ring-white/15 hover:bg-zinc-800"
            : "bg-[#FFC439] text-[#003087] hover:bg-[#f5ba2e]"
        }`}
      >
        <span>{props.busy ? "Abriendo PayPal..." : "Pagar con PayPal"}</span>
        {props.isSandbox && (
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
              isDark ? "bg-white/15 text-white" : "bg-[#003087]/10"
            }`}
          >
            Test
          </span>
        )}
      </button>
    );
  }

  return (
    <div className={props.disabled ? "pointer-events-none opacity-60" : ""}>
      <div ref={containerRef} style={{ colorScheme: "light" }} />
      {sdkState === "loading" && (
        <div
          className={`h-11 animate-pulse rounded-xl ${
            isDark ? "bg-zinc-800/80" : "bg-amber-100/70"
          }`}
        />
      )}
    </div>
  );
}
