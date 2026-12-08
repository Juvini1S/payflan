import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/crypto";
import type {
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRefundInput,
  GatewayRefundResult,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const dlocalMetadata: GatewayMetadata = {
  id: "dlocal",
  name: "dLocal Go",
  region: "latam",
  wave: 3,
  implemented: true,
  description:
    "Pagos locales multi-país en Guatemala y Latinoamérica (tarjetas, transferencias y efectivo) con checkout hospedado PCI-free.",
  supportedCurrencies: ["USD", "GTQ", "MXN", "COP", "BRL", "ARS", "CLP", "PEN"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: true,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "apiKey",
      label: "API Key",
      type: "text",
      required: true,
    },
    {
      key: "secretKey",
      label: "Secret Key",
      type: "secret",
      required: true,
    },
    {
      key: "country",
      label: "País por defecto (ISO-2, ej. GT)",
      type: "text",
      required: false,
      placeholder: "GT",
    },
  ],
};

function getDlocalBaseUrl(mode: "sandbox" | "live"): string {
  return mode === "live"
    ? "https://api.dlocalgo.com/v1"
    : "https://api-sbx.dlocalgo.com/v1";
}

function getDlocalAuthHeader(ctx: GatewayRuntimeContext): string {
  const apiKey = ctx.credentials.apiKey?.trim();
  const secretKey = ctx.credentials.secretKey?.trim();
  if (!apiKey || !secretKey) {
    throw new Error("dLocal Go apiKey and secretKey are required.");
  }
  return `Bearer ${apiKey}:${secretKey}`;
}

export async function verifyDlocalWebhookSignature(params: {
  authorizationHeader: string | null;
  apiKey: string;
  secretKey: string;
  rawBody: string;
}): Promise<boolean> {
  if (!params.authorizationHeader) return false;
  const match = params.authorizationHeader.match(/Signature:\s*([a-f0-9]+)/i);
  if (!match?.[1]) return false;
  const expected = await hmacSha256Hex(
    `${params.apiKey}${params.rawBody}`,
    params.secretKey,
  );
  return timingSafeEqualHex(match[1], expected);
}

export const dlocalGateway: PaymentGatewayAdapter = {
  metadata: dlocalMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const auth = getDlocalAuthHeader(ctx);
    const country = (ctx.credentials.country || "GT").trim().toUpperCase();

    const response = await fetch(`${getDlocalBaseUrl(ctx.mode)}/payments`, {
      method: "POST",
      headers: {
        Authorization: auth,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        amount: Number((input.amountCents / 100).toFixed(2)),
        currency: input.currency.toUpperCase(),
        country,
        order_id: input.orderId,
        description: input.productName.slice(0, 120),
        payer: {
          name: input.customerName || "Cliente",
          email: input.customerEmail,
        },
        success_url: input.successUrl,
        back_url: input.cancelUrl,
        notification_url: input.webhookUrl,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await response.text();
    let data: { id?: string; redirect_url?: string; message?: string };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`dLocal Go returned non-JSON (HTTP ${response.status}).`);
    }

    if (!response.ok || !data.id || !data.redirect_url) {
      throw new Error(
        data.message || `dLocal Go error (HTTP ${response.status})`,
      );
    }

    return {
      flow: "redirect",
      checkoutUrl: data.redirect_url,
      gatewaySessionId: data.id,
      raw: data,
    };
  },

  async refundPayment(
    input: GatewayRefundInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayRefundResult> {
    const auth = getDlocalAuthHeader(ctx);
    const response = await fetch(`${getDlocalBaseUrl(ctx.mode)}/refunds`, {
      method: "POST",
      headers: {
        Authorization: auth,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        payment_id: input.gatewayPaymentId,
        ...(input.amountCents
          ? { amount: Number((input.amountCents / 100).toFixed(2)) }
          : {}),
        currency: input.currency.toUpperCase(),
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const data = (await response.json()) as { id?: string; message?: string };
    if (!response.ok) {
      throw new Error(
        data.message || `dLocal Go refund failed (${response.status})`,
      );
    }
    return { refunded: true, refundId: data.id, raw: data };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const apiKey = ctx.credentials.apiKey?.trim() || "";
    const secretKey = ctx.credentials.secretKey?.trim() || "";
    const authHeader = headers.get("authorization");

    if (!authHeader || !apiKey || !secretKey) {
      throw new Error("Missing dLocal Go webhook signature.");
    }
    const ok = await verifyDlocalWebhookSignature({
      authorizationHeader: authHeader,
      apiKey,
      secretKey,
      rawBody,
    });
    if (!ok) {
      throw new Error("Invalid dLocal Go webhook signature.");
    }

    const payload = JSON.parse(rawBody) as {
      payment_id?: string;
      id?: string;
      order_id?: string;
      status?: string;
      amount?: number;
      currency?: string;
    };

    const paymentId = payload.payment_id || payload.id || crypto.randomUUID();
    const status = (payload.status || "").toUpperCase();

    if (status === "PAID" || status === "COMPLETED" || status === "SUCCESS") {
      return {
        type: "payment.succeeded",
        provider: "dlocal",
        eventId: paymentId,
        orderId: payload.order_id,
        gatewayPaymentId: paymentId,
        amountCents: payload.amount ? Math.round(payload.amount * 100) : undefined,
        currency: payload.currency?.toUpperCase(),
        raw: payload,
      };
    }

    if (status === "REFUNDED") {
      return {
        type: "payment.refunded",
        provider: "dlocal",
        eventId: paymentId,
        orderId: payload.order_id,
        gatewayPaymentId: paymentId,
        raw: payload,
      };
    }

    if (status === "REJECTED" || status === "CANCELLED" || status === "EXPIRED") {
      return {
        type: "payment.failed",
        provider: "dlocal",
        eventId: paymentId,
        orderId: payload.order_id,
        raw: payload,
      };
    }

    return {
      type: "ignored",
      provider: "dlocal",
      eventId: paymentId,
      raw: payload,
    };
  },
};
