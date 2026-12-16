export type GatewayMode = "sandbox" | "live";

export type Wave1GatewayId =
  | "stripe"
  | "paypal"
  | "whop"
  | "recurrente"
  | "manual_bank_gt";

export type PlannedGatewayId =
  | "mercadopago"
  | "pagalo"
  | "tilopay"
  | "qpaypro"
  | "cybersource"
  | "conekta"
  | "openpay"
  | "payu"
  | "dlocal"
  | "crypto";

export type GatewayProviderId = Wave1GatewayId | PlannedGatewayId;

export type GatewayRegion = "global" | "guatemala" | "latam";

export interface GatewayCapabilitySet {
  oneTime: boolean;
  subscriptions: boolean;
  refunds: boolean;
  webhooks: boolean;
  manualVerification: boolean;
}

export interface GatewayCredentialField {
  key: string;
  label: string;
  type: "secret" | "text" | "textarea" | "json";
  required: boolean;
  placeholder?: string;
  helpText?: string;
}

export interface GatewayMetadata {
  id: GatewayProviderId;
  name: string;
  region: GatewayRegion;
  wave: 1 | 2 | 3;
  implemented: boolean;
  description: string;
  supportedCurrencies: string[];
  capabilities: GatewayCapabilitySet;
  credentialFields: GatewayCredentialField[];
  publicConfigFields?: GatewayCredentialField[];
}

export interface GatewayRuntimeContext {
  mode: GatewayMode;
  credentials: Record<string, string>;
  publicConfig: Record<string, unknown>;
  webhookSecret?: string;
}

export interface GatewayCheckoutInput {
  orderId: string;
  orderNumber: string;
  storeId: string;
  storeName: string;
  productName: string;
  productDescription?: string;
  pricingModel: "one_time" | "subscription" | "pwyw";
  billingInterval?: "month" | "year" | null;
  amountCents: number;
  currency: string;
  customerEmail: string;
  customerName?: string;
  successUrl: string;
  cancelUrl: string;
  webhookUrl: string;
  metadata?: Record<string, string>;
}

export interface BankAccountInstruction {
  bankName: string;
  accountType: string;
  accountNumber: string;
  accountHolder: string;
  currency: string;
  qrImageUrl?: string;
  notes?: string;
}

export interface GatewayCheckoutResult {
  flow: "redirect" | "manual_instructions" | "form_post";
  checkoutUrl?: string;
  gatewaySessionId: string;
  formPost?: {
    actionUrl: string;
    fields: Record<string, string>;
  };
  instructions?: {
    referenceCode: string;
    amountCents: number;
    currency: string;
    bankAccounts: BankAccountInstruction[];
    notes?: string;
  };
  raw?: unknown;
}

export interface GatewayCaptureInput {
  gatewaySessionId: string;
  orderId: string;
}

export interface GatewayCaptureResult {
  paid: boolean;
  gatewayPaymentId?: string;
  gatewaySubscriptionId?: string;
  raw?: unknown;
}

export interface GatewayRefundInput {
  gatewayPaymentId: string;
  amountCents?: number;
  currency: string;
  reason?: string;
}

export interface GatewayRefundResult {
  refunded: boolean;
  refundId?: string;
  raw?: unknown;
}

export interface GatewayCancelSubscriptionInput {
  gatewaySubscriptionId: string;
}

export type NormalizedWebhookEventType =
  | "payment.succeeded"
  | "payment.failed"
  | "payment.refunded"
  | "subscription.created"
  | "subscription.renewed"
  | "subscription.cancelled"
  | "ignored";

export interface NormalizedWebhookEvent {
  type: NormalizedWebhookEventType;
  provider: GatewayProviderId;
  eventId: string;
  orderId?: string;
  gatewaySessionId?: string;
  gatewayPaymentId?: string;
  gatewaySubscriptionId?: string;
  amountCents?: number;
  currency?: string;
  raw: unknown;
}

export interface PaymentGatewayAdapter {
  readonly metadata: GatewayMetadata;
  createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult>;
  capturePayment?(
    input: GatewayCaptureInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCaptureResult>;
  refundPayment?(
    input: GatewayRefundInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayRefundResult>;
  cancelSubscription?(
    input: GatewayCancelSubscriptionInput,
    ctx: GatewayRuntimeContext,
  ): Promise<{ cancelled: boolean }>;
  verifyAndParseWebhook?(
    rawBody: string,
    headers: Headers,
    ctx: GatewayRuntimeContext,
  ): Promise<NormalizedWebhookEvent>;
}
