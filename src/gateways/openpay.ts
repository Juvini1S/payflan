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

export const openpayMetadata: GatewayMetadata = {
  id: "openpay",
  name: "Openpay (BBVA)",
  region: "latam",
  wave: 3,
  implemented: true,
  description:
    "Cobros hospedados (PCI-free) con BBVA Openpay en México, Colombia y Perú.",
  supportedCurrencies: ["MXN", "COP", "PEN", "USD"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: true,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "merchantId",
      label: "Merchant ID",
      type: "text",
      required: true,
    },
    {
      key: "privateKey",
      label: "Private Key (sk_...)",
      type: "secret",
      required: true,
    },
    {
      key: "country",
      label: "País (mx | co | pe)",
      type: "text",
      required: false,
      placeholder: "mx",
    },
  ],
};

function getOpenpayBaseUrl(mode: "sandbox" | "live", countryRaw?: string): string {
  const country = (countryRaw || "mx").trim().toLowerCase();
  const tld = country === "co" ? "co" : country === "pe" ? "pe" : "mx";
  return mode === "live"
    ? `https://api.openpay.${tld}/v1`
    : `https://sandbox-api.openpay.${tld}/v1`;
}

export const openpayGateway: PaymentGatewayAdapter = {
  metadata: openpayMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const merchantId = ctx.credentials.merchantId?.trim();
    const privateKey = ctx.credentials.privateKey?.trim();
    if (!merchantId || !privateKey) {
      throw new Error("Openpay merchantId and privateKey are required.");
    }

    const baseUrl = getOpenpayBaseUrl(ctx.mode, ctx.credentials.country);
    const basicAuth = btoa(`${privateKey}:`);

    const response = await fetch(
      `${baseUrl}/${encodeURIComponent(merchantId)}/charges`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          method: "card",
          amount: Number((input.amountCents / 100).toFixed(2)),
          currency: input.currency.toUpperCase(),
          description: input.productName.slice(0, 200),
          order_id: input.orderId,
          confirm: false,
          send_email: false,
          redirect_url: input.successUrl,
          customer: {
            name: input.customerName || "Cliente",
            email: input.customerEmail,
          },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );

    const rawText = await response.text();
    let data: {
      id?: string;
      payment_method?: { url?: string };
      description?: string;
    };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`Openpay returned non-JSON (HTTP ${response.status}).`);
    }

    const checkoutUrl = data.payment_method?.url;
    if (!response.ok || !data.id || !checkoutUrl) {
      throw new Error(
        data.description || `Openpay error (HTTP ${response.status})`,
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
    const merchantId = ctx.credentials.merchantId?.trim();
    const privateKey = ctx.credentials.privateKey?.trim();
    if (!merchantId || !privateKey) {
      throw new Error("Openpay merchantId and privateKey are required.");
    }

    const baseUrl = getOpenpayBaseUrl(ctx.mode, ctx.credentials.country);
    const basicAuth = btoa(`${privateKey}:`);

    const response = await fetch(
      `${baseUrl}/${encodeURIComponent(merchantId)}/charges/${encodeURIComponent(input.gatewayPaymentId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          description: input.reason || "Customer refund",
          ...(input.amountCents
            ? { amount: Number((input.amountCents / 100).toFixed(2)) }
            : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );

    const data = (await response.json()) as { id?: string; description?: string };
    if (!response.ok) {
      throw new Error(
        data.description || `Openpay refund failed (${response.status})`,
      );
    }
    return { refunded: true, refundId: data.id, raw: data };
  },

  async verifyAndParseWebhook(
    rawBody: string,
  ): Promise<NormalizedWebhookEvent> {
    const payload = JSON.parse(rawBody) as {
      type?: string;
      transaction?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
      };
    };

    const tx = payload.transaction ?? {};
    const txId = tx.id || crypto.randomUUID();

    if (payload.type === "charge.succeeded") {
      return {
        type: "payment.succeeded",
        provider: "openpay",
        eventId: txId,
        orderId: tx.order_id,
        gatewayPaymentId: txId,
        amountCents: tx.amount ? Math.round(tx.amount * 100) : undefined,
        currency: tx.currency?.toUpperCase(),
        raw: payload,
      };
    }
    if (payload.type === "charge.refunded") {
      return {
        type: "payment.refunded",
        provider: "openpay",
        eventId: txId,
        orderId: tx.order_id,
        gatewayPaymentId: txId,
        raw: payload,
      };
    }
    if (payload.type === "charge.failed" || payload.type === "charge.cancelled") {
      return {
        type: "payment.failed",
        provider: "openpay",
        eventId: txId,
        orderId: tx.order_id,
        raw: payload,
      };
    }

    return {
      type: "ignored",
      provider: "openpay",
      eventId: txId,
      raw: payload,
    };
  },
};
