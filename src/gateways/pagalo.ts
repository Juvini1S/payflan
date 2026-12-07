import type {
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const pagaloMetadata: GatewayMetadata = {
  id: "pagalo",
  name: "Pagalo (Guatemala)",
  region: "guatemala",
  wave: 2,
  implemented: true,
  description:
    "Pasarela guatemalteca Págalo con links de pago hospedados (PCI-free) en GTQ y USD para Visa y Mastercard.",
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
      key: "idenEmpresa",
      label: "ID Empresa (idenEmpresa)",
      type: "text",
      required: true,
    },
    {
      key: "token",
      label: "Token API",
      type: "secret",
      required: true,
    },
    {
      key: "apiBaseUrl",
      label: "API Base URL (opcional)",
      type: "text",
      required: false,
      placeholder: "https://app.pagalo.co/api/v1",
      helpText:
        "Déjalo vacío para usar el endpoint estándar o pega la URL de tu ambiente Sandbox/Live asignada por Págalo.",
    },
  ],
};

export const pagaloGateway: PaymentGatewayAdapter = {
  metadata: pagaloMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const idenEmpresa = ctx.credentials.idenEmpresa?.trim();
    const token = ctx.credentials.token?.trim();
    if (!idenEmpresa || !token) {
      throw new Error("Pagalo idenEmpresa and token are required.");
    }

    const baseUrl = (
      ctx.credentials.apiBaseUrl?.trim() || "https://app.pagalo.co/api/v1"
    ).replace(/\/+$/, "");

    const amount = Number((input.amountCents / 100).toFixed(2));
    const response = await fetch(`${baseUrl}/payment-links`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        idenEmpresa,
        token,
        currency: input.currency.toUpperCase(),
        total: amount,
        reference: input.orderId,
        order_number: input.orderNumber,
        client: {
          name: input.customerName || "Cliente",
          email: input.customerEmail,
        },
        details: [
          {
            id_producto: input.orderId,
            cantidad: 1,
            tipo: "servicio",
            nombre: input.productName.slice(0, 120),
            precio: amount,
            Subtotal: amount,
          },
        ],
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        webhook_url: input.webhookUrl,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await response.text();
    let data: {
      id?: string;
      uuid?: string;
      url?: string;
      payment_url?: string;
      link?: string;
      message?: string;
      decision?: string;
    };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(
        `Pagalo devolvió una respuesta no-JSON (HTTP ${response.status}). Verifica tu API Base URL y credenciales.`,
      );
    }

    const checkoutUrl = data.payment_url || data.url || data.link;
    if (!response.ok || !checkoutUrl) {
      throw new Error(
        data.message || `Pagalo error (HTTP ${response.status})`,
      );
    }

    return {
      flow: "redirect",
      checkoutUrl,
      gatewaySessionId: data.uuid || data.id || input.orderId,
      raw: data,
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
  ): Promise<NormalizedWebhookEvent> {
    const payload = JSON.parse(rawBody) as {
      id?: string;
      uuid?: string;
      reference?: string;
      order_id?: string;
      status?: string;
      decision?: string;
      total?: number;
      currency?: string;
    };
    const status = (payload.status || payload.decision || "").toLowerCase();
    const orderId = payload.reference || payload.order_id;
    const txId = payload.uuid || payload.id || crypto.randomUUID();

    if (["paid", "approved", "accept", "succeeded", "completed"].includes(status)) {
      return {
        type: "payment.succeeded",
        provider: "pagalo",
        eventId: txId,
        orderId,
        gatewayPaymentId: txId,
        amountCents: payload.total ? Math.round(payload.total * 100) : undefined,
        currency: payload.currency?.toUpperCase(),
        raw: payload,
      };
    }

    if (["declined", "failed", "rejected", "cancelled"].includes(status)) {
      return {
        type: "payment.failed",
        provider: "pagalo",
        eventId: txId,
        orderId,
        raw: payload,
      };
    }

    return {
      type: "ignored",
      provider: "pagalo",
      eventId: txId,
      raw: payload,
    };
  },
};
