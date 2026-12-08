import { sha256Hex, timingSafeEqualHex } from "@/lib/crypto";
import type {
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const payuMetadata: GatewayMetadata = {
  id: "payu",
  name: "PayU LatAm",
  region: "latam",
  wave: 3,
  implemented: true,
  description:
    "WebCheckout hospedado (PCI-free) firmado con SHA-256 para Colombia, México, Perú, Chile, Argentina y Brasil.",
  supportedCurrencies: ["COP", "MXN", "PEN", "CLP", "ARS", "BRL", "USD"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: false,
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
      key: "accountId",
      label: "Account ID",
      type: "text",
      required: true,
    },
    {
      key: "apiKey",
      label: "API Key",
      type: "secret",
      required: true,
    },
  ],
};

export async function signPayURequest(params: {
  apiKey: string;
  merchantId: string;
  referenceCode: string;
  amount: string;
  currency: string;
}): Promise<string> {
  const raw = `${params.apiKey}~${params.merchantId}~${params.referenceCode}~${params.amount}~${params.currency.toUpperCase()}`;
  return sha256Hex(raw);
}

/**
 * Formats amount per PayU LatAm confirmation webhook rule:
 * if second decimal is 0 (e.g. "150.00" or "150.50"), PayU signs with 1 decimal ("150.0" / "150.5").
 */
export function normalizePayUConfirmationValue(rawValue: string): string {
  const num = Number(rawValue);
  if (!Number.isFinite(num)) return rawValue;
  const fixed2 = num.toFixed(2);
  return fixed2.endsWith("0") ? num.toFixed(1) : fixed2;
}

export async function verifyPayUConfirmationSignature(params: {
  apiKey: string;
  merchantId: string;
  referenceSale: string;
  value: string;
  currency: string;
  statePol: string;
  providedSign: string;
}): Promise<boolean> {
  const normalizedVal = normalizePayUConfirmationValue(params.value);
  const candidates = [normalizedVal, params.value];
  for (const val of candidates) {
    const raw = `${params.apiKey}~${params.merchantId}~${params.referenceSale}~${val}~${params.currency.toUpperCase()}~${params.statePol}`;
    const expected = await sha256Hex(raw);
    if (timingSafeEqualHex(params.providedSign, expected)) {
      return true;
    }
  }
  return false;
}

export const payuGateway: PaymentGatewayAdapter = {
  metadata: payuMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const merchantId = ctx.credentials.merchantId?.trim();
    const accountId = ctx.credentials.accountId?.trim();
    const apiKey = ctx.credentials.apiKey?.trim();
    if (!merchantId || !accountId || !apiKey) {
      throw new Error("PayU merchantId, accountId, and apiKey are required.");
    }

    const amount = (input.amountCents / 100).toFixed(2);
    const currency = input.currency.toUpperCase();
    const signature = await signPayURequest({
      apiKey,
      merchantId,
      referenceCode: input.orderId,
      amount,
      currency,
    });

    const actionUrl =
      ctx.mode === "live"
        ? "https://checkout.payulatam.com/ppp-web-gateway-payu/"
        : "https://sandbox.checkout.payulatam.com/ppp-web-gateway-payu/";

    return {
      flow: "form_post",
      gatewaySessionId: input.orderId,
      formPost: {
        actionUrl,
        fields: {
          merchantId,
          accountId,
          description: input.productName.slice(0, 200),
          referenceCode: input.orderId,
          amount,
          tax: "0",
          taxReturnBase: "0",
          currency,
          signature,
          algorithmSignature: "SHA256",
          test: ctx.mode === "live" ? "0" : "1",
          buyerEmail: input.customerEmail,
          buyerFullName: input.customerName || "Cliente",
          responseUrl: input.successUrl,
          confirmationUrl: input.webhookUrl,
        },
      },
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const contentType = headers.get("content-type") || "";
    const fields: Record<string, string> = contentType.includes("application/json")
      ? (JSON.parse(rawBody) as Record<string, string>)
      : Object.fromEntries(new URLSearchParams(rawBody).entries());

    const apiKey = ctx.credentials.apiKey?.trim();
    if (!apiKey || !fields.sign) {
      throw new Error("Missing PayU confirmation signature.");
    }
    const ok = await verifyPayUConfirmationSignature({
      apiKey,
      merchantId: fields.merchant_id || ctx.credentials.merchantId || "",
      referenceSale: fields.reference_sale || "",
      value: fields.value || "0",
      currency: fields.currency || "USD",
      statePol: fields.state_pol || "",
      providedSign: fields.sign,
    });
    if (!ok) {
      throw new Error("Invalid PayU confirmation signature.");
    }

    const statePol = String(fields.state_pol || "");
    const orderId = fields.reference_sale || fields.referenceCode;
    const txId = fields.reference_pol || fields.transaction_id || crypto.randomUUID();

    // PayU state_pol: 4 = APPROVED, 6 = DECLINED, 5 = EXPIRED
    if (statePol === "4") {
      return {
        type: "payment.succeeded",
        provider: "payu",
        eventId: txId,
        orderId,
        gatewayPaymentId: txId,
        amountCents: fields.value
          ? Math.round(Number(fields.value) * 100)
          : undefined,
        currency: fields.currency?.toUpperCase(),
        raw: fields,
      };
    }

    if (statePol === "5" || statePol === "6") {
      return {
        type: "payment.failed",
        provider: "payu",
        eventId: txId,
        orderId,
        raw: fields,
      };
    }

    return {
      type: "ignored",
      provider: "payu",
      eventId: txId,
      raw: fields,
    };
  },
};
