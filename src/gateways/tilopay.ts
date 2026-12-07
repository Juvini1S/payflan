import type {
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

const TILOPAY_API_BASE = "https://app.tilopay.com/api/v1";

export const tilopayMetadata: GatewayMetadata = {
  id: "tilopay",
  name: "Tilopay (Guatemala / Centroamérica)",
  region: "guatemala",
  wave: 2,
  implemented: true,
  description:
    "Pasarela líder en Guatemala y Centroamérica con página de pago hospedada (PCI-free) en GTQ, USD y monedas regionales.",
  supportedCurrencies: ["GTQ", "USD", "CRC", "HNL", "NIO", "PAB"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: false,
    webhooks: true,
    manualVerification: false,
  },
  credentialFields: [
    {
      key: "apiUser",
      label: "API User",
      type: "text",
      required: true,
    },
    {
      key: "apiPassword",
      label: "API Password",
      type: "secret",
      required: true,
    },
    {
      key: "apiKey",
      label: "Merchant API Key",
      type: "secret",
      required: true,
    },
  ],
};

async function getTilopayBearerToken(ctx: GatewayRuntimeContext): Promise<string> {
  const apiuser = ctx.credentials.apiUser?.trim();
  const password = ctx.credentials.apiPassword?.trim();
  if (!apiuser || !password) {
    throw new Error("Tilopay apiUser and apiPassword are required.");
  }

  const res = await fetch(`${TILOPAY_API_BASE}/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ apiuser, password }),
    signal: AbortSignal.timeout(15_000),
  });

  const rawText = await res.text();
  let data: { access_token?: string; message?: string };
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`Tilopay login returned non-JSON (HTTP ${res.status}).`);
  }
  if (!res.ok || !data.access_token) {
    throw new Error(data.message || `Tilopay auth failed (HTTP ${res.status})`);
  }
  return data.access_token;
}

export const tilopayGateway: PaymentGatewayAdapter = {
  metadata: tilopayMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const key = ctx.credentials.apiKey?.trim();
    if (!key) throw new Error("Tilopay apiKey is required.");

    const token = await getTilopayBearerToken(ctx);
    const nameParts = (input.customerName || "Cliente").trim().split(/\s+/);
    const firstName = nameParts[0] || "Cliente";
    const lastName = nameParts.slice(1).join(" ") || "Payments";

    const response = await fetch(`${TILOPAY_API_BASE}/processPayment`, {
      method: "POST",
      headers: {
        Authorization: `bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        redirect: input.successUrl,
        key,
        amount: (input.amountCents / 100).toFixed(2),
        currency: input.currency.toUpperCase(),
        billToFirstName: firstName,
        billToLastName: lastName,
        billToAddress: "Ciudad de Guatemala",
        billToAddress2: "",
        billToCity: "Guatemala",
        billToState: "GT",
        billToZipPostCode: "01001",
        billToCountry: "GT",
        billToTelephone: "00000000",
        billToEmail: input.customerEmail,
        orderNumber: input.orderId,
        capture: 1,
        subscription: 0,
        platform: "api",
        returnData: input.orderId,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await response.text();
    let data: { type?: string; message?: string; url?: string };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`Tilopay returned non-JSON (HTTP ${response.status}).`);
    }

    if (!response.ok || !data.url) {
      throw new Error(
        data.message || `Tilopay processPayment failed (HTTP ${response.status})`,
      );
    }

    return {
      flow: "redirect",
      checkoutUrl: data.url,
      gatewaySessionId: input.orderId,
      raw: data,
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
  ): Promise<NormalizedWebhookEvent> {
    const payload = JSON.parse(rawBody) as {
      code?: string | number;
      order?: string;
      orderNumber?: string;
      returnData?: string;
      "tilopay-transaction"?: string;
      tpt?: string;
      amount?: string | number;
      currency?: string;
    };

    const orderId =
      payload.returnData || payload.orderNumber || payload.order || undefined;
    const txId =
      payload["tilopay-transaction"] || payload.tpt || crypto.randomUUID();

    if (String(payload.code) === "1") {
      return {
        type: "payment.succeeded",
        provider: "tilopay",
        eventId: String(txId),
        orderId,
        gatewayPaymentId: String(txId),
        amountCents: payload.amount
          ? Math.round(Number(payload.amount) * 100)
          : undefined,
        currency: payload.currency?.toUpperCase(),
        raw: payload,
      };
    }

    return {
      type: "payment.failed",
      provider: "tilopay",
      eventId: String(txId),
      orderId,
      raw: payload,
    };
  },
};
