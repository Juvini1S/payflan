import type {
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const qpayProMetadata: GatewayMetadata = {
  id: "qpaypro",
  name: "QPayPro (Guatemala)",
  region: "guatemala",
  wave: 2,
  implemented: true,
  description:
    "Pasarela guatemalteca con checkout hospedado (PCI-free), cobros en GTQ/USD y soporte para VisaCuotas.",
  supportedCurrencies: ["GTQ", "USD"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: false,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "xLogin",
      label: "x_login (Merchant ID)",
      type: "text",
      required: true,
    },
    {
      key: "xPrivateKey",
      label: "x_private_key",
      type: "secret",
      required: true,
    },
    {
      key: "xApiSecret",
      label: "x_api_secret",
      type: "secret",
      required: true,
    },
    {
      key: "endpointUrl",
      label: "Endpoint URL personalizado (opcional)",
      type: "text",
      required: false,
      placeholder: "https://sandbox.qpaypro.com/payment/api_v1",
      helpText:
        "Déjalo vacío para usar el endpoint estándar según modo Sandbox/Live.",
    },
  ],
};

export const qpayProGateway: PaymentGatewayAdapter = {
  metadata: qpayProMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const xLogin = ctx.credentials.xLogin?.trim();
    const xPrivateKey = ctx.credentials.xPrivateKey?.trim();
    const xApiSecret = ctx.credentials.xApiSecret?.trim();
    if (!xLogin || !xPrivateKey || !xApiSecret) {
      throw new Error(
        "QPayPro xLogin, xPrivateKey, and xApiSecret are required.",
      );
    }

    const endpoint =
      ctx.credentials.endpointUrl?.trim() ||
      (ctx.mode === "live"
        ? "https://payments.qpaypro.com/checkout/api_v1"
        : "https://sandbox.qpaypro.com/checkout/api_v1");

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        x_login: xLogin,
        x_private_key: xPrivateKey,
        x_api_secret: xApiSecret,
        x_amount: (input.amountCents / 100).toFixed(2),
        x_currency_code: input.currency.toUpperCase(),
        x_invoice_num: input.orderId,
        x_description: input.productName.slice(0, 120),
        x_email: input.customerEmail,
        x_first_name: input.customerName || "Cliente",
        x_url_success: input.successUrl,
        x_url_cancel: input.cancelUrl,
        x_url_callback: input.webhookUrl,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await response.text();
    let data: {
      checkout_url?: string;
      url?: string;
      redirect_url?: string;
      token?: string;
      id?: string;
      message?: string;
      responseText?: string;
    };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(
        `QPayPro devolvió una respuesta no-JSON (HTTP ${response.status}). Verifica tu Endpoint URL asignado por QPayPro.`,
      );
    }

    const checkoutUrl = data.checkout_url || data.redirect_url || data.url;
    if (!response.ok || !checkoutUrl) {
      throw new Error(
        data.responseText ||
          data.message ||
          `QPayPro error (HTTP ${response.status})`,
      );
    }

    return {
      flow: "redirect",
      checkoutUrl,
      gatewaySessionId: data.token || data.id || input.orderId,
      raw: data,
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
  ): Promise<NormalizedWebhookEvent> {
    const payload = JSON.parse(rawBody) as {
      result?: string | number;
      responseCode?: string;
      status?: string;
      x_invoice_num?: string;
      order_id?: string;
      transaction_id?: string;
      x_amount?: string | number;
      x_currency_code?: string;
    };

    const orderId = payload.x_invoice_num || payload.order_id;
    const txId = payload.transaction_id || crypto.randomUUID();
    const ok =
      String(payload.result) === "1" ||
      payload.responseCode === "00" ||
      (payload.status || "").toLowerCase() === "approved";

    if (ok) {
      return {
        type: "payment.succeeded",
        provider: "qpaypro",
        eventId: txId,
        orderId,
        gatewayPaymentId: txId,
        amountCents: payload.x_amount
          ? Math.round(Number(payload.x_amount) * 100)
          : undefined,
        currency: payload.x_currency_code?.toUpperCase(),
        raw: payload,
      };
    }

    return {
      type: "payment.failed",
      provider: "qpaypro",
      eventId: txId,
      orderId,
      raw: payload,
    };
  },
};
