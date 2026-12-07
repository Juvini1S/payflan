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

const CONEKTA_API_BASE = "https://api.conekta.io";

export const conektaMetadata: GatewayMetadata = {
  id: "conekta",
  name: "Conekta",
  region: "latam",
  wave: 3,
  implemented: true,
  description:
    "Checkout hospedado (PCI-free) para México con tarjetas, OXXO Pay, SPEI y meses sin intereses.",
  supportedCurrencies: ["MXN", "USD"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: true,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "privateKey",
      label: "Private API Key",
      type: "secret",
      required: true,
      placeholder: "key_...",
    },
  ],
};

function conektaHeaders(privateKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${privateKey}`,
    Accept: "application/vnd.conekta-v2.2.0+json",
    "Accept-Language": "es",
    "Content-Type": "application/json",
  };
}

export const conektaGateway: PaymentGatewayAdapter = {
  metadata: conektaMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const privateKey = ctx.credentials.privateKey?.trim();
    if (!privateKey) {
      throw new Error("Conekta privateKey is required.");
    }

    const expiresAt = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
    const response = await fetch(`${CONEKTA_API_BASE}/orders`, {
      method: "POST",
      headers: conektaHeaders(privateKey),
      body: JSON.stringify({
        currency: input.currency.toUpperCase(),
        customer_info: {
          name: input.customerName || "Cliente",
          email: input.customerEmail,
          phone: "+5215555555555",
        },
        line_items: [
          {
            name: input.productName.slice(0, 120),
            unit_price: input.amountCents,
            quantity: 1,
          },
        ],
        metadata: {
          order_id: input.orderId,
          order_number: input.orderNumber,
          store_id: input.storeId,
        },
        checkout: {
          name: input.productName.slice(0, 120),
          type: "HostedPayment",
          allowed_payment_methods: ["card", "cash", "bank_transfer"],
          success_url: input.successUrl,
          failure_url: input.cancelUrl,
          redirection_time: 4,
          expires_at: expiresAt,
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await response.text();
    let data: {
      id?: string;
      checkout?: { id?: string; url?: string };
      details?: Array<{ message?: string }>;
      message?: string;
    };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`Conekta returned non-JSON (HTTP ${response.status}).`);
    }

    const checkoutUrl = data.checkout?.url;
    if (!response.ok || !data.id || !checkoutUrl) {
      const detail = data.details?.[0]?.message || data.message;
      throw new Error(detail || `Conekta error (HTTP ${response.status})`);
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
    const privateKey = ctx.credentials.privateKey?.trim();
    if (!privateKey) throw new Error("Conekta privateKey is required.");

    const response = await fetch(
      `${CONEKTA_API_BASE}/orders/${encodeURIComponent(input.gatewayPaymentId)}/refunds`,
      {
        method: "POST",
        headers: conektaHeaders(privateKey),
        body: JSON.stringify({
          reason: input.reason || "requested_by_client",
          ...(input.amountCents ? { amount: input.amountCents } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );

    const data = (await response.json()) as { id?: string; message?: string };
    if (!response.ok) {
      throw new Error(data.message || `Conekta refund failed (${response.status})`);
    }
    return { refunded: true, refundId: data.id, raw: data };
  },

  async verifyAndParseWebhook(
    rawBody: string,
  ): Promise<NormalizedWebhookEvent> {
    const event = JSON.parse(rawBody) as {
      id?: string;
      type?: string;
      data?: {
        object?: {
          id?: string;
          amount?: number;
          currency?: string;
          metadata?: Record<string, string>;
        };
      };
    };

    const obj = event.data?.object ?? {};
    const orderId = obj.metadata?.order_id;
    const eventId = event.id || crypto.randomUUID();

    if (event.type === "order.paid") {
      return {
        type: "payment.succeeded",
        provider: "conekta",
        eventId,
        orderId,
        gatewaySessionId: obj.id,
        gatewayPaymentId: obj.id,
        amountCents: obj.amount,
        currency: obj.currency?.toUpperCase(),
        raw: event,
      };
    }

    if (event.type === "order.refunded" || event.type === "order.partially_refunded") {
      return {
        type: "payment.refunded",
        provider: "conekta",
        eventId,
        orderId,
        gatewayPaymentId: obj.id,
        amountCents: obj.amount,
        raw: event,
      };
    }

    if (event.type === "order.declined" || event.type === "order.expired") {
      return {
        type: "payment.failed",
        provider: "conekta",
        eventId,
        orderId,
        raw: event,
      };
    }

    return {
      type: "ignored",
      provider: "conekta",
      eventId,
      raw: event,
    };
  },
};
