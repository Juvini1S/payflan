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

const MP_API_BASE = "https://api.mercadopago.com";

export const mercadoPagoMetadata: GatewayMetadata = {
  id: "mercadopago",
  name: "Mercado Pago",
  region: "latam",
  wave: 2,
  implemented: true,
  description:
    "Checkout Pro en Latinoamérica (tarjetas locales, efectivo, transferencias y billetera Mercado Pago).",
  supportedCurrencies: ["MXN", "ARS", "BRL", "CLP", "COP", "PEN", "UYU", "USD"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: true,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "accessToken",
      label: "Access Token",
      type: "secret",
      required: true,
      placeholder: "TEST-... o APP_USR-...",
    },
    {
      key: "webhookSecret",
      label: "Webhook Secret (opcional)",
      type: "secret",
      required: false,
    },
  ],
};

export async function verifyMercadoPagoSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
  webhookSecret: string;
}): Promise<boolean> {
  if (!params.xSignature || !params.webhookSecret) return false;
  let ts = "";
  let v1 = "";
  for (const part of params.xSignature.split(",")) {
    const [k, v] = part.split("=").map((s) => s.trim());
    if (k === "ts" && v) ts = v;
    if (k === "v1" && v) v1 = v;
  }
  if (!ts || !v1) return false;

  const manifest = `id:${params.dataId};request-id:${params.xRequestId || ""};ts:${ts};`;
  const expected = await hmacSha256Hex(manifest, params.webhookSecret);
  return timingSafeEqualHex(v1, expected);
}

export const mercadoPagoGateway: PaymentGatewayAdapter = {
  metadata: mercadoPagoMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const accessToken = ctx.credentials.accessToken?.trim();
    if (!accessToken) {
      throw new Error("Mercado Pago accessToken is required.");
    }

    const response = await fetch(`${MP_API_BASE}/checkout/preferences`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        items: [
          {
            id: input.orderId,
            title: input.productName.slice(0, 200),
            description: (input.productDescription || input.productName).slice(
              0,
              250,
            ),
            quantity: 1,
            currency_id: input.currency.toUpperCase(),
            unit_price: Number((input.amountCents / 100).toFixed(2)),
          },
        ],
        payer: {
          email: input.customerEmail,
          ...(input.customerName ? { name: input.customerName } : {}),
        },
        external_reference: input.orderId,
        notification_url: input.webhookUrl,
        back_urls: {
          success: input.successUrl,
          pending: input.successUrl,
          failure: input.cancelUrl,
        },
        auto_return: "approved",
        metadata: {
          order_id: input.orderId,
          order_number: input.orderNumber,
          store_id: input.storeId,
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await response.text();
    let data: {
      id?: string;
      init_point?: string;
      sandbox_init_point?: string;
      message?: string;
    };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`Mercado Pago returned non-JSON (HTTP ${response.status}).`);
    }

    const checkoutUrl =
      ctx.mode === "sandbox"
        ? data.sandbox_init_point || data.init_point
        : data.init_point;

    if (!response.ok || !data.id || !checkoutUrl) {
      throw new Error(
        data.message || `Mercado Pago error (HTTP ${response.status})`,
      );
    }

    return {
      flow: "redirect",
      checkoutUrl,
      gatewaySessionId: data.id,
      raw: data,
    };
  },

  async refundPayment(
    input: GatewayRefundInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayRefundResult> {
    const accessToken = ctx.credentials.accessToken?.trim();
    if (!accessToken) {
      throw new Error("Mercado Pago accessToken is required.");
    }

    const body = input.amountCents
      ? { amount: Number((input.amountCents / 100).toFixed(2)) }
      : {};

    const res = await fetch(
      `${MP_API_BASE}/v1/payments/${encodeURIComponent(input.gatewayPaymentId)}/refunds`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const data = (await res.json()) as {
      id?: string | number;
      status?: string;
      message?: string;
    };
    if (!res.ok) {
      throw new Error(data.message || `Mercado Pago refund failed (${res.status})`);
    }
    return {
      refunded: data.status === "approved" || res.ok,
      refundId: data.id ? String(data.id) : undefined,
      raw: data,
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const payload = JSON.parse(rawBody) as {
      id?: string | number;
      type?: string;
      action?: string;
      data?: { id?: string | number };
    };
    const dataId = payload.data?.id ? String(payload.data.id) : "";
    const secret = ctx.webhookSecret || ctx.credentials.webhookSecret;

    if (secret && dataId) {
      const ok = await verifyMercadoPagoSignature({
        xSignature: headers.get("x-signature"),
        xRequestId: headers.get("x-request-id"),
        dataId,
        webhookSecret: secret,
      });
      if (!ok) {
        throw new Error("Invalid Mercado Pago webhook signature.");
      }
    }

    if (payload.type === "payment" && dataId) {
      const accessToken = ctx.credentials.accessToken?.trim();
      if (!accessToken) {
        throw new Error("Mercado Pago accessToken is required to verify payment.");
      }
      const paymentRes = await fetch(
        `${MP_API_BASE}/v1/payments/${encodeURIComponent(dataId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(15_000),
        },
      );
      const payment = (await paymentRes.json()) as {
        id?: string | number;
        status?: string;
        external_reference?: string;
        transaction_amount?: number;
        currency_id?: string;
      };
      if (!paymentRes.ok) {
        throw new Error(`Could not fetch Mercado Pago payment ${dataId}.`);
      }

      if (payment.status === "approved") {
        return {
          type: "payment.succeeded",
          provider: "mercadopago",
          eventId: String(payload.id || dataId),
          orderId: payment.external_reference,
          gatewayPaymentId: String(payment.id || dataId),
          amountCents: payment.transaction_amount
            ? Math.round(payment.transaction_amount * 100)
            : undefined,
          currency: payment.currency_id?.toUpperCase(),
          raw: payment,
        };
      }
      if (payment.status === "refunded") {
        return {
          type: "payment.refunded",
          provider: "mercadopago",
          eventId: String(payload.id || dataId),
          orderId: payment.external_reference,
          gatewayPaymentId: String(payment.id || dataId),
          raw: payment,
        };
      }
      if (payment.status === "rejected" || payment.status === "cancelled") {
        return {
          type: "payment.failed",
          provider: "mercadopago",
          eventId: String(payload.id || dataId),
          orderId: payment.external_reference,
          raw: payment,
        };
      }
    }

    return {
      type: "ignored",
      provider: "mercadopago",
      eventId: String(payload.id || crypto.randomUUID()),
      raw: payload,
    };
  },
};
