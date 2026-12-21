import { timingSafeEqualHex } from "@/lib/crypto";
import type {
  GatewayCancelSubscriptionInput,
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayMode,
  GatewayRefundInput,
  GatewayRefundResult,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

const encoder = new TextEncoder();

export const whopMetadata: GatewayMetadata = {
  id: "whop",
  name: "Whop",
  region: "global",
  wave: 1,
  implemented: true,
  description:
    "Checkout hospedado de Whop (PCI-free) para tarjetas internacionales, Apple Pay, Google Pay, pagos únicos y suscripciones.",
  supportedCurrencies: ["USD", "EUR", "GBP", "CAD", "MXN", "AUD", "BRL", "COP"],
  capabilities: {
    oneTime: true,
    subscriptions: true,
    refunds: true,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "apiKey",
      label: "Whop API Key",
      type: "secret",
      required: true,
      placeholder: "apik_...",
      helpText:
        "Genera una API Key en Whop Dashboard → Developer → API Keys con permisos de checkout, payments y memberships.",
    },
    {
      key: "companyId",
      label: "Account / Company ID (biz_...)",
      type: "text",
      required: true,
      placeholder: "biz_xxxxxxxxxxxxxx",
      helpText: "El identificador biz_... de tu cuenta/empresa en Whop.",
    },
    {
      key: "productId",
      label: "Product ID de Whop (opcional, prod_...)",
      type: "text",
      required: false,
      placeholder: "prod_xxxxxxxxxxxxxx",
      helpText:
        "Opcional: si deseas vincular los cobros dinámicos a un producto específico creado en Whop.",
    },
    {
      key: "webhookSecret",
      label: "Webhook Signing Secret (ws_...)",
      type: "secret",
      required: false,
      placeholder: "ws_...",
      helpText:
        "Secreto Standard Webhooks configurado en Whop → Developer → Webhooks.",
    },
  ],
};

function getWhopApiBase(mode: GatewayMode): string {
  return mode === "sandbox"
    ? "https://sandbox-api.whop.com/api/v1"
    : "https://api.whop.com/api/v1";
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function hmacSha256Base64WithKeyBytes(
  message: string,
  keyBytes: Uint8Array,
): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(keyBytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(message),
  );
  return bytesToBase64(new Uint8Array(sig));
}

function readHeaderValue(
  headers: Headers | Record<string, string | null>,
  name: string,
): string | null {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name);
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && v) return v;
  }
  return null;
}

/**
 * Verifies Whop Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
 * Whop `ws_...` secrets are used as raw UTF-8 bytes without base64 decoding.
 */
export async function verifyWhopSignature(
  rawBody: string,
  headers: Headers | Record<string, string | null>,
  webhookSecret: string,
  toleranceSeconds = 300,
): Promise<boolean> {
  const webhookId = readHeaderValue(headers, "webhook-id");
  const webhookTimestamp = readHeaderValue(headers, "webhook-timestamp");
  const webhookSignature = readHeaderValue(headers, "webhook-signature");

  if (!webhookId || !webhookTimestamp || !webhookSignature || !webhookSecret) {
    return false;
  }

  const tsNum = Number(webhookTimestamp);
  if (!Number.isFinite(tsNum)) return false;
  const age = Math.abs(Math.floor(Date.now() / 1000) - tsNum);
  if (age > toleranceSeconds) return false;

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const candidateSecrets: Uint8Array[] = [encoder.encode(webhookSecret)];

  // Also support Standard Webhooks `whsec_<base64>` if user configured one
  if (webhookSecret.startsWith("whsec_")) {
    try {
      candidateSecrets.push(base64ToBytes(webhookSecret.slice("whsec_".length)));
    } catch {
      // Ignore invalid base64
    }
  }

  const providedSigs = webhookSignature
    .split(" ")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith("v1,"))
    .map((entry) => entry.slice(3));

  if (providedSigs.length === 0) return false;

  for (const keyBytes of candidateSecrets) {
    const expectedB64 = await hmacSha256Base64WithKeyBytes(
      signedContent,
      keyBytes,
    );
    const expectedHex = bytesToHex(encoder.encode(expectedB64));
    for (const sig of providedSigs) {
      const sigHex = bytesToHex(encoder.encode(sig));
      if (timingSafeEqualHex(sigHex, expectedHex)) {
        return true;
      }
    }
  }

  return false;
}

async function whopRequest<T>(
  mode: GatewayMode,
  path: string,
  apiKey: string,
  body?: Record<string, unknown>,
  method: "POST" | "GET" | "DELETE" = "POST",
): Promise<T> {
  const response = await fetch(`${getWhopApiBase(mode)}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });

  const text = await response.text();
  let data: (T & { error?: { message?: string } | string; message?: string }) | null =
    null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Whop returned non-JSON (HTTP ${response.status}).`);
  }

  if (!response.ok || !data) {
    const errMsg =
      (typeof data?.error === "string"
        ? data.error
        : data?.error?.message) ||
      data?.message ||
      `Whop API error (HTTP ${response.status})`;
    throw new Error(errMsg);
  }

  return data;
}

export const whopGateway: PaymentGatewayAdapter = {
  metadata: whopMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const apiKey = ctx.credentials.apiKey?.trim();
    const accountId = ctx.credentials.companyId?.trim();
    const productId = ctx.credentials.productId?.trim();
    if (!apiKey || !accountId) {
      throw new Error("Whop apiKey and companyId (biz_...) are required.");
    }

    const isSubscription = input.pricingModel === "subscription";
    const priceDecimal = Number((input.amountCents / 100).toFixed(2));
    const currencyLower = input.currency.toLowerCase();

    const variantPayload: Record<string, unknown> = {
      title: input.productName.slice(0, 120),
      billing_type: isSubscription ? "renewal" : "one_time",
      // For Whop renewal plans, first invoice charges `initial_price + renewal_price`.
      // Keep `initial_price: 0` on subscriptions so the buyer is only charged once today.
      initial_price: isSubscription ? 0 : priceDecimal,
      currency: currencyLower,
      // Keep checkout strictly in the product's base currency (e.g. USD) instead of
      // local presentment conversion, which unlocks ACH, Wire, and Crypto methods.
      adaptive_pricing_enabled: false,
    };

    if (productId) {
      variantPayload.product_id = productId;
    } else if (isSubscription) {
      // Whop requires product details (or an existing product_id) when creating a renewal plan.
      // Using a deterministic external_identifier reuses the same Whop product across checkouts.
      const slugBase = input.productName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 48);
      variantPayload.product = {
        external_identifier: `payflan-${input.storeId.slice(0, 12)}-${slugBase || "product"}`,
        title: input.productName.slice(0, 80),
        ...(input.productDescription
          ? { description: input.productDescription.slice(0, 500) }
          : {}),
      };
    }

    if (isSubscription) {
      variantPayload.renewal_price = priceDecimal;
      variantPayload.billing_period = input.billingInterval === "year" ? 365 : 30;
    }

    const checkoutBody = {
      account_id: accountId,
      mode: "payment",
      redirect_url: input.successUrl,
      metadata: {
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        storeId: input.storeId,
        customerEmail: input.customerEmail,
        ...(input.metadata ?? {}),
      },
      variant: variantPayload,
    };

    let checkout: {
      id: string;
      purchase_url?: string;
      variant?: { id?: string };
      plan?: { id?: string };
    };
    try {
      checkout = await whopRequest<{
        id: string;
        purchase_url?: string;
        variant?: { id?: string };
        plan?: { id?: string };
      }>(ctx.mode, "/checkout_configurations", apiKey, checkoutBody);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/adaptive_pricing/i.test(msg)) {
        const { adaptive_pricing_enabled: _unused, ...fallbackVariant } =
          variantPayload;
        void _unused;
        checkout = await whopRequest<{
          id: string;
          purchase_url?: string;
          variant?: { id?: string };
          plan?: { id?: string };
        }>(ctx.mode, "/checkout_configurations", apiKey, {
          ...checkoutBody,
          variant: fallbackVariant,
        });
      } else {
        throw err;
      }
    }

    if (!checkout.purchase_url) {
      throw new Error("Whop did not return a purchase_url.");
    }

    return {
      flow: "redirect",
      checkoutUrl: checkout.purchase_url,
      gatewaySessionId: checkout.id,
      raw: checkout,
    };
  },

  async capturePayment(
    input: { gatewaySessionId: string; orderId: string },
    ctx: GatewayRuntimeContext,
  ) {
    const apiKey = ctx.credentials.apiKey?.trim();
    if (!apiKey) throw new Error("Whop apiKey is required.");

    const paymentId = input.gatewaySessionId.trim();
    if (!paymentId.startsWith("pay_")) {
      return { paid: false };
    }

    const payment = await whopRequest<{
      id: string;
      status?: string;
      substatus?: string;
      membership_id?: string | null;
      membership?: { id?: string | null } | null;
      metadata?: Record<string, string>;
    }>(
      ctx.mode,
      `/payments/${encodeURIComponent(paymentId)}`,
      apiKey,
      undefined,
      "GET",
    );

    const metaOrderId = payment.metadata?.orderId;
    if (metaOrderId && metaOrderId !== input.orderId) {
      throw new Error("Whop payment metadata does not match this order.");
    }

    const paid =
      payment.status === "paid" ||
      payment.status === "succeeded" ||
      payment.substatus === "succeeded";

    const gatewaySubscriptionId =
      (typeof payment.membership_id === "string" && payment.membership_id) ||
      (typeof payment.membership?.id === "string" && payment.membership.id) ||
      undefined;

    return {
      paid,
      gatewayPaymentId: payment.id,
      gatewaySubscriptionId,
      raw: payment,
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const webhookSecret = ctx.credentials.webhookSecret || ctx.webhookSecret;
    if (!webhookSecret) {
      throw new Error(
        "Whop webhookSecret (ws_...) is required to verify incoming webhooks.",
      );
    }

    const valid = await verifyWhopSignature(rawBody, headers, webhookSecret);
    if (!valid) {
      throw new Error("Invalid Whop webhook signature.");
    }

    const event = JSON.parse(rawBody) as {
      id?: string;
      type?: string;
      action?: string;
      data?: Record<string, unknown>;
    };

    const eventType = String(event.type || event.action || "");
    const obj = (event.data ?? {}) as Record<string, unknown>;
    const metadata = (obj.metadata ?? {}) as Record<string, string>;
    const checkoutConfig = (obj.checkout_configuration ?? {}) as Record<
      string,
      unknown
    >;
    const membership = (obj.membership ?? {}) as Record<string, unknown>;

    const orderId =
      typeof metadata.orderId === "string" ? metadata.orderId : undefined;
    const gatewaySessionId =
      typeof checkoutConfig.id === "string"
        ? checkoutConfig.id
        : typeof obj.checkout_configuration_id === "string"
          ? obj.checkout_configuration_id
          : undefined;
    const gatewayPaymentId = typeof obj.id === "string" ? obj.id : undefined;
    const gatewaySubscriptionId =
      typeof membership.id === "string"
        ? membership.id
        : typeof obj.membership_id === "string"
          ? obj.membership_id
          : undefined;

    const rawAmount =
      typeof obj.final_amount === "number"
        ? obj.final_amount
        : typeof obj.total === "number"
          ? obj.total
          : undefined;
    const amountCents =
      rawAmount !== undefined
        ? Number.isInteger(rawAmount)
          ? rawAmount
          : Math.round(rawAmount * 100)
        : undefined;

    const currency =
      typeof obj.currency === "string" ? obj.currency.toUpperCase() : undefined;

    if (eventType === "payment.succeeded") {
      return {
        provider: "whop",
        eventId: event.id || `whop_${gatewayPaymentId || Date.now()}`,
        type: "payment.succeeded",
        orderId,
        gatewaySessionId,
        gatewayPaymentId,
        gatewaySubscriptionId,
        amountCents,
        currency,
        raw: event,
      };
    }

    if (eventType === "payment.failed") {
      return {
        provider: "whop",
        eventId: event.id || `whop_fail_${gatewayPaymentId || Date.now()}`,
        type: "payment.failed",
        orderId,
        gatewaySessionId,
        gatewayPaymentId,
        raw: event,
      };
    }

    if (eventType === "payment.refunded") {
      return {
        provider: "whop",
        eventId: event.id || `whop_ref_${gatewayPaymentId || Date.now()}`,
        type: "payment.refunded",
        orderId,
        gatewayPaymentId,
        amountCents,
        currency,
        raw: event,
      };
    }

    if (
      eventType === "membership.went_invalid" ||
      eventType === "membership.cancelled" ||
      eventType === "membership.deactivated"
    ) {
      return {
        provider: "whop",
        eventId: event.id || `whop_sub_${gatewayPaymentId || Date.now()}`,
        type: "subscription.cancelled",
        orderId,
        gatewaySubscriptionId: gatewaySubscriptionId || gatewayPaymentId,
        raw: event,
      };
    }

    return {
      provider: "whop",
      eventId: event.id || `whop_ign_${Date.now()}`,
      type: "ignored",
      raw: event,
    };
  },

  async refundPayment(
    input: GatewayRefundInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayRefundResult> {
    const apiKey = ctx.credentials.apiKey?.trim();
    if (!apiKey) throw new Error("Whop apiKey is required.");

    const body: Record<string, unknown> = {};
    if (input.amountCents !== undefined) {
      body.partial_amount = Number((input.amountCents / 100).toFixed(2));
    }

    const res = await whopRequest<{ id?: string; status?: string }>(
      ctx.mode,
      `/payments/${encodeURIComponent(input.gatewayPaymentId)}/refund`,
      apiKey,
      body,
    );

    return {
      refunded: true,
      refundId: res.id || `whop_ref_${input.gatewayPaymentId}`,
      raw: res,
    };
  },

  async cancelSubscription(
    input: GatewayCancelSubscriptionInput,
    ctx: GatewayRuntimeContext,
  ): Promise<{ cancelled: boolean }> {
    const apiKey = ctx.credentials.apiKey?.trim();
    if (!apiKey) throw new Error("Whop apiKey is required.");

    await whopRequest(
      ctx.mode,
      `/memberships/${encodeURIComponent(input.gatewaySubscriptionId)}/cancel`,
      apiKey,
      {},
    );
    return { cancelled: true };
  },
};
