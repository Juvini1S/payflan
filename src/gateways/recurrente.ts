import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/crypto";
import type {
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

const RECURRENTE_API_BASE = "https://app.recurrente.com/api";

export const recurrenteMetadata: GatewayMetadata = {
  id: "recurrente",
  name: "Recurrente (Guatemala)",
  region: "guatemala",
  wave: 1,
  implemented: true,
  description:
    "Pasarela nativa de Guatemala con soporte para GTQ y USD, tarjetas Visa/Mastercard, cobros únicos y suscripciones.",
  supportedCurrencies: ["GTQ", "USD"],
  capabilities: {
    oneTime: true,
    subscriptions: true,
    refunds: false,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "secretKey",
      label: "Secret Key (X-SECRET-KEY)",
      type: "secret",
      required: true,
      placeholder: "sk_test_... o sk_live_... (64 caracteres)",
      helpText:
        "Copia tu llave secreta completa desde Recurrente → Configuración → Desarrolladores.",
    },
    {
      key: "webhookSecret",
      label: "Webhook Secret (opcional)",
      type: "secret",
      required: false,
      placeholder: "whsec_...",
    },
  ],
};

function getRecurrenteHeaders(ctx: GatewayRuntimeContext): Record<string, string> {
  const secretKey = ctx.credentials.secretKey?.trim();
  if (!secretKey) {
    throw new Error("Recurrente secretKey (X-SECRET-KEY) is required.");
  }
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-SECRET-KEY": secretKey,
  };
}

async function recurrenteJsonRequest<T>(
  path: string,
  headers: Record<string, string>,
  payload: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(`${RECURRENTE_API_BASE}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  const rawText = await response.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    const snippet = rawText.replace(/\s+/g, " ").trim().slice(0, 180);
    throw new Error(
      `Recurrente devolvió una respuesta no-JSON (HTTP ${response.status} en ${path}): ${snippet || "respuesta vacía"}`,
    );
  }

  if (!response.ok) {
    const errors = data.errors
      ? ` — ${JSON.stringify(data.errors)}`
      : "";
    const msg =
      (typeof data.message === "string" && data.message) ||
      (typeof data.error === "string" && data.error) ||
      `HTTP ${response.status}`;
    throw new Error(`Recurrente error: ${msg}${errors}`);
  }

  return data as T;
}

export async function verifyRecurrenteCheckout(
  checkoutId: string,
  ctx: GatewayRuntimeContext,
): Promise<{ paid: boolean; status: string; paymentId?: string; raw: unknown }> {
  const headers = getRecurrenteHeaders(ctx);
  const response = await fetch(
    `${RECURRENTE_API_BASE}/checkouts/${encodeURIComponent(checkoutId)}`,
    {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(15_000),
    },
  );
  const rawText = await response.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error(
      `Recurrente verify returned non-JSON (HTTP ${response.status}).`,
    );
  }
  if (!response.ok) {
    throw new Error(
      (typeof data.message === "string" && data.message) ||
        `Recurrente verify error (${response.status})`,
    );
  }
  const status = String(data.status || "").toLowerCase();
  const paid =
    status === "paid" ||
    status === "completed" ||
    status === "succeeded" ||
    Boolean(data.paid_at);
  return {
    paid,
    status: status || "unknown",
    paymentId:
      typeof data.payment_id === "string"
        ? data.payment_id
        : typeof data.id === "string"
          ? data.id
          : checkoutId,
    raw: data,
  };
}

export const recurrenteGateway: PaymentGatewayAdapter = {
  metadata: recurrenteMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const currency = input.currency.toUpperCase();
    if (currency !== "GTQ" && currency !== "USD") {
      throw new Error(
        `Recurrente solo soporta GTQ y USD (se recibió ${currency}).`,
      );
    }

    const minCents = currency === "GTQ" ? 500 : 100;
    if (input.amountCents < minCents) {
      throw new Error(
        `El monto mínimo en Recurrente para ${currency} es ${(minCents / 100).toFixed(2)}.`,
      );
    }

    const headers = getRecurrenteHeaders(ctx);
    const isSub = input.pricingModel === "subscription";

    let items: Array<Record<string, unknown>>;

    if (isSub) {
      // Recurrente subscriptions require creating a product with recurring prices_attributes first
      const productRes = await recurrenteJsonRequest<{
        id?: string;
        prices?: Array<{ id?: string }>;
      }>("/products", headers, {
        product: {
          name: input.productName.slice(0, 100),
          prices_attributes: [
            {
              amount_in_cents: input.amountCents,
              currency,
              charge_type: "recurring",
              billing_interval:
                input.billingInterval === "year" ? "year" : "month",
              billing_interval_count: 1,
            },
          ],
        },
      });
      const priceId = productRes.prices?.[0]?.id;
      if (!priceId) {
        throw new Error(
          "Recurrente no devolvió un price_id al crear el producto recurrente.",
        );
      }
      items = [{ price_id: priceId, quantity: 1 }];
    } else {
      items = [
        {
          name: input.productName.slice(0, 100),
          currency,
          amount_in_cents: input.amountCents,
          quantity: 1,
          charge_type: "one_time",
        },
      ];
    }

    const data = await recurrenteJsonRequest<{
      id?: string;
      checkout_url?: string;
    }>("/checkouts", headers, {
      items,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      metadata: {
        order_id: input.orderId,
        order_number: input.orderNumber,
        store_id: input.storeId,
        customer_email: input.customerEmail,
      },
    });

    if (!data.id || !data.checkout_url) {
      throw new Error(
        `Recurrente no devolvió checkout_url: ${JSON.stringify(data)}`,
      );
    }

    return {
      flow: "redirect",
      checkoutUrl: data.checkout_url,
      gatewaySessionId: data.id,
      raw: data,
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const secret = (ctx.webhookSecret || ctx.credentials.webhookSecret || "").trim();
    const svixId = headers.get("svix-id")?.trim();
    const svixTimestamp = headers.get("svix-timestamp")?.trim();
    const svixSignature = headers.get("svix-signature")?.trim();
    const legacySig = headers.get("x-recurrente-signature")?.trim();

    if (secret) {
      if (svixId && svixTimestamp && svixSignature) {
        const tsSec = Number(svixTimestamp);
        if (
          !Number.isFinite(tsSec) ||
          Math.abs(Math.floor(Date.now() / 1000) - tsSec) > 300
        ) {
          throw new Error("Expired Recurrente Svix webhook timestamp.");
        }
        const rawKeyB64 = secret.startsWith("whsec_") ? secret.slice(6) : secret;
        const keyBytes = Uint8Array.from(atob(rawKeyB64), (c) => c.charCodeAt(0));
        const cryptoKey = await crypto.subtle.importKey(
          "raw",
          keyBytes,
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"],
        );
        const signedBytes = new TextEncoder().encode(
          `${svixId}.${svixTimestamp}.${rawBody}`,
        );
        const sigBuf = await crypto.subtle.sign("HMAC", cryptoKey, signedBytes);
        const expectedB64 = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));
        const candidates = svixSignature
          .split(/\s+/)
          .map((entry) => entry.split(",")[1])
          .filter((v): v is string => Boolean(v));
        const matched = candidates.some((cand) =>
          timingSafeEqualHex(cand, expectedB64),
        );
        if (!matched) {
          throw new Error("Invalid Recurrente Svix webhook signature.");
        }
      } else if (legacySig) {
        const expected = await hmacSha256Hex(rawBody, secret);
        if (!timingSafeEqualHex(legacySig, expected)) {
          throw new Error("Invalid Recurrente webhook signature.");
        }
      } else {
        throw new Error("Missing Recurrente webhook signature header.");
      }
    }

    const payload = JSON.parse(rawBody) as {
      id?: string;
      event_type?: string;
      checkout?: { id?: string; metadata?: Record<string, string> };
      payment?: { id?: string; amount_in_cents?: number; currency?: string };
      subscription?: { id?: string };
      metadata?: Record<string, string>;
    };

    const meta = payload.checkout?.metadata ?? payload.metadata ?? {};
    const eventType = (payload.event_type || "").toLowerCase();

    if (
      eventType === "payment_intent.succeeded" ||
      eventType === "checkout.completed"
    ) {
      // If no webhookSecret is configured, verify checkout status server-to-server via Recurrente API
      if (!secret) {
        const checkoutId = payload.checkout?.id;
        if (!checkoutId) {
          throw new Error(
            "Recurrente webhook secret is required to verify this event.",
          );
        }
        const verified = await verifyRecurrenteCheckout(checkoutId, ctx);
        if (!verified.paid) {
          throw new Error("Unverified Recurrente checkout payment rejected.");
        }
      }
      return {
        type: "payment.succeeded",
        provider: "recurrente",
        eventId: payload.id || crypto.randomUUID(),
        orderId: meta.order_id,
        gatewaySessionId: payload.checkout?.id,
        gatewayPaymentId: payload.payment?.id || payload.id,
        gatewaySubscriptionId: payload.subscription?.id,
        amountCents: payload.payment?.amount_in_cents,
        currency: payload.payment?.currency?.toUpperCase(),
        raw: payload,
      };
    }

    if (eventType === "payment_intent.failed") {
      return {
        type: "payment.failed",
        provider: "recurrente",
        eventId: payload.id || crypto.randomUUID(),
        orderId: meta.order_id,
        gatewaySessionId: payload.checkout?.id,
        raw: payload,
      };
    }

    if (
      eventType === "subscription.cancelled" ||
      eventType === "subscription.canceled"
    ) {
      return {
        type: "subscription.cancelled",
        provider: "recurrente",
        eventId: payload.id || crypto.randomUUID(),
        orderId: meta.order_id,
        gatewaySubscriptionId: payload.subscription?.id,
        raw: payload,
      };
    }

    return {
      type: "ignored",
      provider: "recurrente",
      eventId: payload.id || crypto.randomUUID(),
      raw: payload,
    };
  },
};
