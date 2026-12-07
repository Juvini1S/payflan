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
      key: "publicKey",
      label: "Public Key (X-PUBLIC-KEY)",
      type: "text",
      required: true,
      placeholder: "pk_test_... o pk_live_...",
    },
    {
      key: "secretKey",
      label: "Secret Key (X-SECRET-KEY)",
      type: "secret",
      required: true,
      placeholder: "sk_test_... o sk_live_...",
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
  const { publicKey, secretKey } = ctx.credentials;
  if (!publicKey || !secretKey) {
    throw new Error("Recurrente publicKey and secretKey are required.");
  }
  return {
    "Content-Type": "application/json",
    "X-PUBLIC-KEY": publicKey,
    "X-SECRET-KEY": secretKey,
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
      throw new Error(`Recurrente only supports GTQ and USD (received ${currency}).`);
    }

    const headers = getRecurrenteHeaders(ctx);
    const isSub = input.pricingModel === "subscription";

    // Recurrente supports creating an inline item directly in /checkouts
    const item: Record<string, unknown> = {
      name: input.productName.slice(0, 100),
      currency,
      amount_in_cents: input.amountCents,
      quantity: 1,
    };
    if (isSub) {
      item.charge_type = "recurring";
      item.billing_interval = input.billingInterval === "year" ? "year" : "month";
      item.billing_interval_count = 1;
    }

    const response = await fetch(`${RECURRENTE_API_BASE}/checkouts`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        items: [item],
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        metadata: {
          order_id: input.orderId,
          order_number: input.orderNumber,
          store_id: input.storeId,
          customer_email: input.customerEmail,
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const data = (await response.json()) as {
      id?: string;
      checkout_url?: string;
      error?: string;
      message?: string;
    };
    if (!response.ok || !data.id || !data.checkout_url) {
      throw new Error(
        data.error || data.message || `Recurrente error (${response.status})`,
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
    const secret = ctx.webhookSecret || ctx.credentials.webhookSecret;
    const providedSig =
      headers.get("x-recurrente-signature") || headers.get("svix-signature");

    if (secret && providedSig && !headers.get("svix-id")) {
      const expected = await hmacSha256Hex(rawBody, secret);
      if (!timingSafeEqualHex(providedSig, expected)) {
        throw new Error("Invalid Recurrente webhook signature.");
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

    if (eventType === "subscription.cancelled" || eventType === "subscription.canceled") {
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
