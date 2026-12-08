import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/crypto";
import type {
  GatewayCancelSubscriptionInput,
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRefundInput,
  GatewayRefundResult,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

const STRIPE_API_BASE = "https://api.stripe.com/v1";

export const stripeMetadata: GatewayMetadata = {
  id: "stripe",
  name: "Stripe",
  region: "global",
  wave: 1,
  implemented: true,
  description:
    "Tarjetas internacionales, Apple Pay, Google Pay, suscripciones y Stripe Tax.",
  supportedCurrencies: ["USD", "GTQ", "EUR", "MXN", "CAD", "GBP", "COP", "BRL"],
  capabilities: {
    oneTime: true,
    subscriptions: true,
    refunds: true,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "secretKey",
      label: "Secret Key",
      type: "secret",
      required: true,
      placeholder: "sk_test_... o sk_live_...",
    },
    {
      key: "webhookSecret",
      label: "Webhook Signing Secret",
      type: "secret",
      required: false,
      placeholder: "whsec_...",
    },
  ],
};

async function stripeRequest<T>(
  path: string,
  secretKey: string,
  params?: Record<string, string>,
  method: "POST" | "DELETE" | "GET" = "POST",
): Promise<T> {
  const body =
    method === "POST" && params
      ? new URLSearchParams(params).toString()
      : undefined;

  const response = await fetch(`${STRIPE_API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body,
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await response.json()) as T & {
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(data.error?.message || `Stripe error (${response.status})`);
  }
  return data;
}

export async function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  toleranceSeconds = 300,
): Promise<boolean> {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = signatureHeader.split(",").map((p) => p.trim());
  let timestamp = "";
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split("=");
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }
  if (!timestamp || signatures.length === 0) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;
  const age = Math.abs(Math.floor(Date.now() / 1000) - tsNum);
  if (age > toleranceSeconds) return false;

  const expected = await hmacSha256Hex(`${timestamp}.${rawBody}`, webhookSecret);
  return signatures.some((sig) => timingSafeEqualHex(sig, expected));
}

export const stripeGateway: PaymentGatewayAdapter = {
  metadata: stripeMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const secretKey = ctx.credentials.secretKey;
    if (!secretKey) {
      throw new Error("Stripe secretKey is required.");
    }

    const isSubscription = input.pricingModel === "subscription";
    const params: Record<string, string> = {
      mode: isSubscription ? "subscription" : "payment",
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      customer_email: input.customerEmail,
      client_reference_id: input.orderId,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": input.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(input.amountCents),
      "line_items[0][price_data][product_data][name]": input.productName,
      "metadata[order_id]": input.orderId,
      "metadata[order_number]": input.orderNumber,
      "metadata[store_id]": input.storeId,
    };

    if (input.productDescription) {
      params["line_items[0][price_data][product_data][description]"] =
        input.productDescription.slice(0, 300);
    }

    if (isSubscription) {
      params["line_items[0][price_data][recurring][interval]"] =
        input.billingInterval === "year" ? "year" : "month";
      params["subscription_data[metadata][order_id]"] = input.orderId;
      params["subscription_data[metadata][store_id]"] = input.storeId;
    }

    const session = await stripeRequest<{ id: string; url: string }>(
      "/checkout/sessions",
      secretKey,
      params,
      "POST",
    );

    return {
      flow: "redirect",
      checkoutUrl: session.url,
      gatewaySessionId: session.id,
      raw: session,
    };
  },

  async refundPayment(
    input: GatewayRefundInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayRefundResult> {
    const secretKey = ctx.credentials.secretKey;
    if (!secretKey) throw new Error("Stripe secretKey is required.");

    const params: Record<string, string> = {
      payment_intent: input.gatewayPaymentId,
    };
    if (input.amountCents && input.amountCents > 0) {
      params.amount = String(input.amountCents);
    }

    const refund = await stripeRequest<{ id: string; status: string }>(
      "/refunds",
      secretKey,
      params,
      "POST",
    );
    return {
      refunded: refund.status === "succeeded" || refund.status === "pending",
      refundId: refund.id,
      raw: refund,
    };
  },

  async cancelSubscription(
    input: GatewayCancelSubscriptionInput,
    ctx: GatewayRuntimeContext,
  ): Promise<{ cancelled: boolean }> {
    const secretKey = ctx.credentials.secretKey;
    if (!secretKey) throw new Error("Stripe secretKey is required.");

    await stripeRequest(
      `/subscriptions/${encodeURIComponent(input.gatewaySubscriptionId)}`,
      secretKey,
      undefined,
      "DELETE",
    );
    return { cancelled: true };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const secret = (ctx.webhookSecret || ctx.credentials.webhookSecret || "").trim();
    if (!secret) {
      throw new Error("Stripe webhook secret is not configured.");
    }
    const ok = await verifyStripeSignature(
      rawBody,
      headers.get("stripe-signature"),
      secret,
    );
    if (!ok) {
      throw new Error("Invalid Stripe webhook signature.");
    }

    const event = JSON.parse(rawBody) as {
      id: string;
      type: string;
      data?: { object?: Record<string, unknown> };
    };
    const obj = event.data?.object ?? {};
    const metadata = (obj.metadata as Record<string, string> | undefined) ?? {};

    if (event.type === "checkout.session.completed") {
      return {
        type: "payment.succeeded",
        provider: "stripe",
        eventId: event.id,
        orderId: metadata.order_id || (obj.client_reference_id as string | undefined),
        gatewaySessionId: obj.id as string | undefined,
        gatewayPaymentId:
          typeof obj.payment_intent === "string"
            ? obj.payment_intent
            : (obj.id as string | undefined),
        gatewaySubscriptionId:
          typeof obj.subscription === "string" ? obj.subscription : undefined,
        amountCents:
          typeof obj.amount_total === "number" ? obj.amount_total : undefined,
        currency:
          typeof obj.currency === "string"
            ? obj.currency.toUpperCase()
            : undefined,
        raw: event,
      };
    }

    if (event.type === "charge.refunded") {
      return {
        type: "payment.refunded",
        provider: "stripe",
        eventId: event.id,
        gatewayPaymentId:
          typeof obj.payment_intent === "string" ? obj.payment_intent : undefined,
        amountCents:
          typeof obj.amount_refunded === "number"
            ? obj.amount_refunded
            : undefined,
        raw: event,
      };
    }

    if (event.type === "customer.subscription.deleted") {
      return {
        type: "subscription.cancelled",
        provider: "stripe",
        eventId: event.id,
        orderId: metadata.order_id,
        gatewaySubscriptionId: obj.id as string | undefined,
        raw: event,
      };
    }

    return {
      type: "ignored",
      provider: "stripe",
      eventId: event.id,
      raw: event,
    };
  },
};
