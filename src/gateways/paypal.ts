import type {
  GatewayCancelSubscriptionInput,
  GatewayCaptureInput,
  GatewayCaptureResult,
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRefundInput,
  GatewayRefundResult,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const paypalMetadata: GatewayMetadata = {
  id: "paypal",
  name: "PayPal",
  region: "global",
  wave: 1,
  implemented: true,
  description:
    "Checkout global con saldo PayPal y tarjetas, captura de órdenes y reembolsos.",
  supportedCurrencies: ["USD", "EUR", "MXN", "CAD", "GBP", "BRL"],
  capabilities: {
    oneTime: true,
    subscriptions: true,
    refunds: true,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "clientId",
      label: "Client ID",
      type: "text",
      required: true,
    },
    {
      key: "clientSecret",
      label: "Client Secret",
      type: "secret",
      required: true,
    },
    {
      key: "webhookId",
      label: "Webhook ID (opcional)",
      type: "text",
      required: false,
    },
  ],
};

function getPayPalBaseUrl(mode: "sandbox" | "live"): string {
  return mode === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

async function getAccessToken(ctx: GatewayRuntimeContext): Promise<string> {
  const { clientId, clientSecret } = ctx.credentials;
  if (!clientId || !clientSecret) {
    throw new Error("PayPal clientId and clientSecret are required.");
  }

  const basic = btoa(`${clientId}:${clientSecret}`);
  const response = await fetch(`${getPayPalBaseUrl(ctx.mode)}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await response.json()) as {
    access_token?: string;
    error_description?: string;
  };
  if (!response.ok || !data.access_token) {
    throw new Error(
      data.error_description || `PayPal auth failed (${response.status})`,
    );
  }
  return data.access_token;
}

export const paypalGateway: PaymentGatewayAdapter = {
  metadata: paypalMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const accessToken = await getAccessToken(ctx);
    const amountValue = (input.amountCents / 100).toFixed(2);

    const response = await fetch(
      `${getPayPalBaseUrl(ctx.mode)}/v2/checkout/orders`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [
            {
              reference_id: input.orderId,
              custom_id: input.orderId,
              description: input.productName.slice(0, 120),
              amount: {
                currency_code: input.currency.toUpperCase(),
                value: amountValue,
              },
            },
          ],
          payment_source: {
            paypal: {
              experience_context: {
                brand_name: input.storeName.slice(0, 120),
                return_url: input.successUrl,
                cancel_url: input.cancelUrl,
                user_action: "PAY_NOW",
              },
            },
          },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );

    const order = (await response.json()) as {
      id: string;
      links?: Array<{ rel: string; href: string }>;
      message?: string;
    };
    if (!response.ok || !order.id) {
      throw new Error(order.message || `PayPal error (${response.status})`);
    }

    const approveLink =
      order.links?.find((l) => l.rel === "payer-action" || l.rel === "approve")
        ?.href ?? "";

    return {
      flow: "redirect",
      checkoutUrl: approveLink,
      gatewaySessionId: order.id,
      raw: order,
    };
  },

  async capturePayment(
    input: GatewayCaptureInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCaptureResult> {
    const accessToken = await getAccessToken(ctx);
    const response = await fetch(
      `${getPayPalBaseUrl(ctx.mode)}/v2/checkout/orders/${encodeURIComponent(input.gatewaySessionId)}/capture`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(15_000),
      },
    );

    const data = (await response.json()) as {
      status?: string;
      purchase_units?: Array<{
        payments?: { captures?: Array<{ id: string; status: string }> };
      }>;
      message?: string;
    };
    if (!response.ok) {
      throw new Error(data.message || `PayPal capture failed (${response.status})`);
    }

    const capture = data.purchase_units?.[0]?.payments?.captures?.[0];
    return {
      paid: data.status === "COMPLETED" || capture?.status === "COMPLETED",
      gatewayPaymentId: capture?.id ?? input.gatewaySessionId,
      raw: data,
    };
  },

  async refundPayment(
    input: GatewayRefundInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayRefundResult> {
    const accessToken = await getAccessToken(ctx);
    const body = input.amountCents
      ? {
          amount: {
            value: (input.amountCents / 100).toFixed(2),
            currency_code: input.currency.toUpperCase(),
          },
        }
      : {};

    const response = await fetch(
      `${getPayPalBaseUrl(ctx.mode)}/v2/payments/captures/${encodeURIComponent(input.gatewayPaymentId)}/refund`,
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
    const data = (await response.json()) as { id?: string; status?: string; message?: string };
    if (!response.ok) {
      throw new Error(data.message || `PayPal refund failed (${response.status})`);
    }
    return {
      refunded: data.status === "COMPLETED" || data.status === "PENDING",
      refundId: data.id,
      raw: data,
    };
  },

  async cancelSubscription(
    input: GatewayCancelSubscriptionInput,
    ctx: GatewayRuntimeContext,
  ): Promise<{ cancelled: boolean }> {
    const accessToken = await getAccessToken(ctx);
    const response = await fetch(
      `${getPayPalBaseUrl(ctx.mode)}/v1/billing/subscriptions/${encodeURIComponent(input.gatewaySubscriptionId)}/cancel`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ reason: "Cancelled by user" }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok && response.status !== 204) {
      throw new Error(`PayPal subscription cancel failed (${response.status})`);
    }
    return { cancelled: true };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const event = JSON.parse(rawBody) as {
      id: string;
      event_type: string;
      resource?: Record<string, unknown>;
    };

    const webhookId = (ctx.webhookSecret || ctx.credentials.webhookId || "").trim();
    const transmissionSig = headers.get("paypal-transmission-sig");
    if (!webhookId || !transmissionSig) {
      throw new Error(
        "PayPal webhook verification requires webhookId and signature headers.",
      );
    }

    const accessToken = await getAccessToken(ctx);
    const verifyRes = await fetch(
      `${getPayPalBaseUrl(ctx.mode)}/v1/notifications/verify-webhook-signature`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          auth_algo: headers.get("paypal-auth-algo"),
          cert_url: headers.get("paypal-cert-url"),
          transmission_id: headers.get("paypal-transmission-id"),
          transmission_sig: transmissionSig,
          transmission_time: headers.get("paypal-transmission-time"),
          webhook_id: webhookId,
          webhook_event: event,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    const verified = (await verifyRes.json()) as { verification_status?: string };
    if (!verifyRes.ok || verified.verification_status !== "SUCCESS") {
      throw new Error("Invalid PayPal webhook signature.");
    }

    const resource = event.resource ?? {};
    if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
      return {
        type: "payment.succeeded",
        provider: "paypal",
        eventId: event.id,
        orderId: resource.custom_id as string | undefined,
        gatewayPaymentId: resource.id as string | undefined,
        raw: event,
      };
    }
    if (event.event_type === "PAYMENT.CAPTURE.REFUNDED") {
      return {
        type: "payment.refunded",
        provider: "paypal",
        eventId: event.id,
        orderId: resource.custom_id as string | undefined,
        gatewayPaymentId: resource.id as string | undefined,
        raw: event,
      };
    }
    if (event.event_type === "BILLING.SUBSCRIPTION.CANCELLED") {
      return {
        type: "subscription.cancelled",
        provider: "paypal",
        eventId: event.id,
        gatewaySubscriptionId: resource.id as string | undefined,
        raw: event,
      };
    }

    return {
      type: "ignored",
      provider: "paypal",
      eventId: event.id,
      raw: event,
    };
  },
};
