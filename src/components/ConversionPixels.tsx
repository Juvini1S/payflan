"use client";

import { useEffect } from "react";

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

  useEffect(() => {
    if (!validMeta && !validGa4 && !validTikTok) return;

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
    validMeta,
    validGa4,
    validTikTok,
    props.event,
    props.valueCents,
    props.currency,
    props.orderId,
    props.contentName,
  ]);

  return null;
}
