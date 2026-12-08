import { hmacSha256Base64 } from "@/lib/crypto";
import type {
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRuntimeContext,
  NormalizedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const cyberSourceMetadata: GatewayMetadata = {
  id: "cybersource",
  name: "CyberSource / VisaNet-NeoNet (Guatemala)",
  region: "guatemala",
  wave: 2,
  implemented: true,
  description:
    "Integración bancaria directa en Guatemala (NeoNet / VisaNet / BAC) usando Secure Acceptance Hosted Checkout firmado con HMAC-SHA256 (100% PCI SAQ-A).",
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
      key: "profileId",
      label: "Profile ID",
      type: "text",
      required: true,
      placeholder: "Secure Acceptance Profile ID",
    },
    {
      key: "accessKey",
      label: "Access Key",
      type: "text",
      required: true,
      placeholder: "Secure Acceptance Access Key",
    },
    {
      key: "secretKey",
      label: "Secret Key",
      type: "secret",
      required: true,
      placeholder: "HMAC-SHA256 Secret Key de Business Center",
    },
  ],
};

export async function signCyberSourceFields(
  fields: Record<string, string>,
  secretKey: string,
): Promise<string> {
  const signedFieldNames = (fields.signed_field_names || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const dataToSign = signedFieldNames
    .map((name) => `${name}=${fields[name] ?? ""}`)
    .join(",");
  return hmacSha256Base64(dataToSign, secretKey);
}

export async function verifyCyberSourceSignature(
  fields: Record<string, string>,
  secretKey: string,
): Promise<boolean> {
  if (!fields.signature || !fields.signed_field_names) return false;
  const expected = await signCyberSourceFields(fields, secretKey);
  return fields.signature.trim() === expected.trim();
}

function formatIsoUtcNoMillis(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export const cyberSourceGateway: PaymentGatewayAdapter = {
  metadata: cyberSourceMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const profileId = ctx.credentials.profileId?.trim();
    const accessKey = ctx.credentials.accessKey?.trim();
    const secretKey = ctx.credentials.secretKey?.trim();
    if (!profileId || !accessKey || !secretKey) {
      throw new Error(
        "CyberSource profileId, accessKey, and secretKey are required.",
      );
    }

    const transactionUuid = crypto.randomUUID().replace(/-/g, "");
    const signedDateTime = formatIsoUtcNoMillis(new Date());
    const signedFieldNames = [
      "access_key",
      "profile_id",
      "transaction_uuid",
      "signed_field_names",
      "unsigned_field_names",
      "signed_date_time",
      "locale",
      "transaction_type",
      "reference_number",
      "amount",
      "currency",
      "override_custom_receipt_page",
      "override_custom_cancel_page",
      "bill_to_email",
    ].join(",");

    const fields: Record<string, string> = {
      access_key: accessKey,
      profile_id: profileId,
      transaction_uuid: transactionUuid,
      signed_field_names: signedFieldNames,
      unsigned_field_names: "",
      signed_date_time: signedDateTime,
      locale: "es",
      transaction_type: "sale",
      reference_number: input.orderId,
      amount: (input.amountCents / 100).toFixed(2),
      currency: input.currency.toUpperCase(),
      override_custom_receipt_page: input.successUrl,
      override_custom_cancel_page: input.cancelUrl,
      bill_to_email: input.customerEmail,
    };

    fields.signature = await signCyberSourceFields(fields, secretKey);

    const actionUrl =
      ctx.mode === "live"
        ? "https://secureacceptance.cybersource.com/pay"
        : "https://testsecureacceptance.cybersource.com/pay";

    return {
      flow: "form_post",
      gatewaySessionId: transactionUuid,
      formPost: {
        actionUrl,
        fields,
      },
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent> {
    const contentType = headers.get("content-type") || "";
    let fields: Record<string, string>;

    if (contentType.includes("application/json")) {
      fields = JSON.parse(rawBody) as Record<string, string>;
    } else {
      const params = new URLSearchParams(rawBody);
      fields = Object.fromEntries(params.entries());
    }

    const secretKey = ctx.credentials.secretKey?.trim();
    if (!secretKey || !fields.signature) {
      throw new Error("Missing CyberSource Secure Acceptance signature.");
    }
    const valid = await verifyCyberSourceSignature(fields, secretKey);
    if (!valid) {
      throw new Error("Invalid CyberSource Secure Acceptance signature.");
    }

    const decision = (fields.decision || "").toUpperCase();
    const orderId = fields.req_reference_number || fields.reference_number;
    const txId =
      fields.transaction_id ||
      fields.req_transaction_uuid ||
      crypto.randomUUID();

    if (decision === "ACCEPT") {
      return {
        type: "payment.succeeded",
        provider: "cybersource",
        eventId: txId,
        orderId,
        gatewayPaymentId: txId,
        amountCents: fields.auth_amount
          ? Math.round(Number(fields.auth_amount) * 100)
          : undefined,
        currency: fields.req_currency?.toUpperCase(),
        raw: fields,
      };
    }

    if (decision === "DECLINE" || decision === "ERROR" || decision === "CANCEL") {
      return {
        type: "payment.failed",
        provider: "cybersource",
        eventId: txId,
        orderId,
        raw: fields,
      };
    }

    return {
      type: "ignored",
      provider: "cybersource",
      eventId: txId,
      raw: fields,
    };
  },
};
