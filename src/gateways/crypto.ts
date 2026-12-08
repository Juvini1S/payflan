import { hmacSha512Hex, timingSafeEqualHex } from "@/lib/crypto";
import type {
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const cryptoMetadata: GatewayMetadata = {
  id: "crypto",
  name: "Cripto — USDT / USDC / BTC (NOWPayments)",
  region: "global",
  wave: 3,
  implemented: true,
  description:
    "Facturas cripto hospedadas (PCI-free) para cobrar en USDT, USDC, Bitcoin, Ethereum y +200 criptomonedas vía NOWPayments.",
  supportedCurrencies: ["USD", "EUR", "GTQ", "MXN", "USDT", "USDC", "BTC"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: false,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "apiKey",
      label: "NOWPayments API Key (x-api-key)",
      type: "secret",
      required: true,
    },
    {
      key: "ipnSecret",
      label: "IPN Secret Key (HMAC-SHA512)",
      type: "secret",
      required: false,
      helpText:
        "Usado para validar el encabezado x-nowpayments-sig en webhooks.",
    },
  ],
};

function sortObjectKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysDeep);
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([a], [b]) => a.localeCompare(b),
    );
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      out[k] = sortObjectKeysDeep(v);
    }
    return out;
  }
  return value;
}

export async function verifyNowPaymentsSignature(
  payload: Record<string, unknown>,
  providedSig: string | null,
  ipnSecret: string,
): Promise<boolean> {
  if (!providedSig || !ipnSecret) return false;
  const canonical = JSON.stringify(sortObjectKeysDeep(payload));
  const expected = await hmacSha512Hex(canonical, ipnSecret);
  return timingSafeEqualHex(providedSig, expected);
}

function getNowPaymentsBaseUrl(mode: "sandbox" | "live"): string {
  return mode === "live"
    ? "https://api.nowpayments.io/v1"
    : "https://api-sandbox.nowpayments.io/v1";
}

export const cryptoGateway: PaymentGatewayAdapter = {
  metadata: cryptoMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const apiKey = ctx.credentials.apiKey?.trim();
    if (!apiKey) {
      throw new Error("NOWPayments apiKey is required.");
    }

    const response = await fetch(`${getNowPaymentsBaseUrl(ctx.mode)}/invoice`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        price_amount: Number((input.amountCents / 100).toFixed(2)),
        price_currency: input.currency.toLowerCase(),
        order_id: input.orderId,
        order_description: input.productName.slice(0, 200),
        ipn_callback_url: input.webhookUrl,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await response.text();
    let data: { id?: string; invoice_url?: string; message?: string };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`NOWPayments returned non-JSON (HTTP ${response.status}).`);
    }

    if (!response.ok || !data.id || !data.invoice_url) {
      throw new Error(
        data.message || `NOWPayments error (HTTP ${response.status})`,
      );
    }

    return {
      flow: "redirect",
      checkoutUrl: data.invoice_url,
      gatewaySessionId: String(data.id),
      raw: data,
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const payload = JSON.parse(rawBody) as Record<string, unknown> & {
      payment_id?: string | number;
      invoice_id?: string | number;
      order_id?: string;
      payment_status?: string;
      price_amount?: number;
      price_currency?: string;
    };

    const secret = (ctx.webhookSecret || ctx.credentials.ipnSecret || "").trim();
    if (!secret) {
      throw new Error("NOWPayments IPN secret is not configured.");
    }
    const ok = await verifyNowPaymentsSignature(
      payload,
      headers.get("x-nowpayments-sig"),
      secret,
    );
    if (!ok) {
      throw new Error("Invalid NOWPayments HMAC-SHA512 signature.");
    }

    const status = String(payload.payment_status || "").toLowerCase();
    const txId = String(
      payload.payment_id || payload.invoice_id || crypto.randomUUID(),
    );

    if (status === "finished" || status === "confirmed") {
      return {
        type: "payment.succeeded",
        provider: "crypto",
        eventId: txId,
        orderId: payload.order_id,
        gatewayPaymentId: txId,
        amountCents: payload.price_amount
          ? Math.round(payload.price_amount * 100)
          : undefined,
        currency: payload.price_currency?.toUpperCase(),
        raw: payload,
      };
    }

    if (status === "failed" || status === "expired") {
      return {
        type: "payment.failed",
        provider: "crypto",
        eventId: txId,
        orderId: payload.order_id,
        raw: payload,
      };
    }

    if (status === "refunded") {
      return {
        type: "payment.refunded",
        provider: "crypto",
        eventId: txId,
        orderId: payload.order_id,
        gatewayPaymentId: txId,
        raw: payload,
      };
    }

    return {
      type: "ignored",
      provider: "crypto",
      eventId: txId,
      raw: payload,
    };
  },
};
