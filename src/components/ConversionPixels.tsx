"use client";

import { useEffect, useState } from "react";

interface ConversionPixelsProps {
  metaPixelId?: string | null;
  ga4MeasurementId?: string | null;
  tiktokPixelId?: string | null;
  event: "InitiateCheckout" | "Purchase";
  valueCents: number;
  currency: string;
  orderId?: string;
  contentName?: string;
}

const META_ID_RE = /^[0-9]{5,25}$/;
const GA4_ID_RE = /^G-[A-Z0-9]{4,20}$/i;
const TIKTOK_ID_RE = /^[A-Z0-9]{8,30}$/i;

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
    ttq?: {
      track?: (event: string, data?: Record<string, unknown>) => void;
      page?: () => void;
      load?: (id: string) => void;
    };
  }
}

export function ConversionPixels(props: ConversionPixelsProps) {
  const metaId = props.metaPixelId?.trim() || "";
  const ga4Id = props.ga4MeasurementId?.trim().toUpperCase() || "";
  const tiktokId = props.tiktokPixelId?.trim().toUpperCase() || "";

  const validMeta = META_ID_RE.test(metaId) ? metaId : "";
  const validGa4 = GA4_ID_RE.test(ga4Id) ? ga4Id : "";
  const validTikTok = TIKTOK_ID_RE.test(tiktokId) ? tiktokId : "";
  const hasAnyPixel = Boolean(validMeta || validGa4 || validTikTok);

  const [consent, setConsent] = useState<"pending" | "accepted" | "declined">("declined");
  const [isEs, setIsEs] = useState(false);

  useEffect(() => {
    if (!hasAnyPixel) return;
    try {
      setIsEs(document.documentElement.lang?.toLowerCase().startsWith("es") ?? false);
      const saved = localStorage.getItem("payflan-pixel-consent");
      if (saved === "accepted" || saved === "declined") {
        setConsent(saved);
      } else {
        setConsent("pending");
      }
    } catch {
      setConsent("pending");
    }
  }, [hasAnyPixel]);

  useEffect(() => {
    if (!hasAnyPixel || consent !== "accepted") return;

    // Prevent duplicate Purchase firing on page refresh
    const dedupeKey =
      props.event === "Purchase" && props.orderId
        ? `payflan_pixel_purchase_${props.orderId}`
        : null;
    if (dedupeKey) {
      try {
        if (sessionStorage.getItem(dedupeKey) === "1") return;
        sessionStorage.setItem(dedupeKey, "1");
      } catch {
        // Ignore restricted storage
      }
    }

    const value = Number((Math.max(0, props.valueCents) / 100).toFixed(2));
    const currency = (props.currency || "USD").toUpperCase();

    // 1. Meta Pixel
    if (validMeta) {
      if (!window.fbq) {
        const fbqShim = function (...args: unknown[]) {
          (fbqShim as unknown as { queue: unknown[] }).queue.push(args);
        };
        (fbqShim as unknown as { queue: unknown[]; loaded: boolean; version: string }).queue = [];
        (fbqShim as unknown as { loaded: boolean }).loaded = true;
        (fbqShim as unknown as { version: string }).version = "2.0";
        window.fbq = fbqShim;
        window._fbq = fbqShim;

        const script = document.createElement("script");
        script.async = true;
        script.src = "https://connect.facebook.net/en_US/fbevents.js";
        document.head.appendChild(script);
      }
      window.fbq("init", validMeta);
      window.fbq("track", "PageView");
      window.fbq("track", props.event, {
        value,
        currency,
        ...(props.contentName ? { content_name: props.contentName } : {}),
        ...(props.orderId ? { order_id: props.orderId } : {}),
      });
    }

    // 2. Google Analytics 4 (gtag)
    if (validGa4) {
      if (!window.dataLayer) {
        window.dataLayer = [];
      }
      if (!window.gtag) {
        window.gtag = function (...args: unknown[]) {
          window.dataLayer?.push(args);
        };
        const script = document.createElement("script");
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(validGa4)}`;
        document.head.appendChild(script);
      }
      window.gtag("js", new Date());
      window.gtag("config", validGa4);
      if (props.event === "Purchase") {
        window.gtag("event", "purchase", {
          transaction_id: props.orderId || undefined,
          value,
          currency,
          items: props.contentName
            ? [{ item_name: props.contentName, price: value, quantity: 1 }]
            : undefined,
        });
      } else {
        window.gtag("event", "begin_checkout", {
          value,
          currency,
          items: props.contentName
            ? [{ item_name: props.contentName, price: value, quantity: 1 }]
            : undefined,
        });
      }
    }

    // 3. TikTok Pixel
    if (validTikTok) {
      if (!document.getElementById("payflan-ttq-sdk")) {
        const script = document.createElement("script");
        script.id = "payflan-ttq-sdk";
        script.async = true;
        script.src = `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(validTikTok)}&lib=ttq`;
        script.onload = () => {
          window.ttq?.load?.(validTikTok);
          window.ttq?.page?.();
          window.ttq?.track?.(
            props.event === "Purchase" ? "CompletePayment" : "InitiateCheckout",
            {
              value,
              currency,
              content_name: props.contentName,
            },
          );
        };
        document.head.appendChild(script);
      } else {
        window.ttq?.track?.(
          props.event === "Purchase" ? "CompletePayment" : "InitiateCheckout",
          {
            value,
            currency,
            content_name: props.contentName,
          },
        );
      }
    }
  }, [
    hasAnyPixel,
    consent,
    validMeta,
    validGa4,
    validTikTok,
    props.event,
    props.valueCents,
    props.currency,
    props.orderId,
    props.contentName,
  ]);

  if (!hasAnyPixel || consent !== "pending") {
    return null;
  }

  function handleConsent(choice: "accepted" | "declined") {
    try {
      localStorage.setItem("payflan-pixel-consent", choice);
    } catch {
      // Ignore storage errors
    }
    setConsent(choice);
  }

  return (
    <div
      role="dialog"
      aria-label={isEs ? "Preferencias de cookies" : "Cookie preferences"}
      className="fixed bottom-4 right-4 z-50 max-w-sm rounded-2xl border border-slate-200/90 bg-white/95 p-4 text-xs text-slate-700 shadow-xl backdrop-blur-md"
    >
      <p className="font-semibold text-slate-900">
        {isEs ? "Cookies de analítica y medición" : "Analytics & conversion cookies"}
      </p>
      <p className="mt-1 leading-5 text-slate-500">
        {isEs
          ? "Esta tienda usa píxeles de conversión (Meta, GA4 o TikTok) únicamente si aceptas. Las cookies esenciales de pago siempre están activas."
          : "This store uses conversion pixels (Meta, GA4, or TikTok) only if you accept. Strictly necessary checkout cookies are always active."}
      </p>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => handleConsent("declined")}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-600 transition hover:bg-slate-50"
        >
          {isEs ? "Rechazar" : "Decline"}
        </button>
        <button
          type="button"
          onClick={() => handleConsent("accepted")}
          className="btn-primary rounded-lg px-3 py-1.5 font-semibold text-white transition"
        >
          {isEs ? "Aceptar" : "Accept"}
        </button>
      </div>
    </div>
  );
}
