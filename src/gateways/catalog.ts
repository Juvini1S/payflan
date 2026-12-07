import { manualBankGtGateway } from "./manual-bank-gt";
import { paypalGateway } from "./paypal";
import { recurrenteGateway } from "./recurrente";
import { stripeGateway } from "./stripe";
import type {
  GatewayMetadata,
  GatewayProviderId,
  PaymentGatewayAdapter,
} from "./types";

const adapterRegistry = new Map<GatewayProviderId, PaymentGatewayAdapter>([
  ["stripe", stripeGateway],
  ["paypal", paypalGateway],
  ["recurrente", recurrenteGateway],
  ["manual_bank_gt", manualBankGtGateway],
]);

/**
 * Planned Wave 2 & Wave 3 gateway catalog definitions so the UI and architecture
 * expose the full roadmap cleanly while keeping adapter registration modular.
 */
export const PLANNED_GATEWAY_CATALOG: GatewayMetadata[] = [
  {
    id: "mercadopago",
    name: "Mercado Pago",
    region: "latam",
    wave: 2,
    implemented: false,
    description: "Checkout Pro, tarjetas locales y suscripciones en LatAm.",
    supportedCurrencies: ["MXN", "ARS", "BRL", "CLP", "COP", "PEN", "UYU", "USD"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "accessToken", label: "Access Token", type: "secret", required: true },
      { key: "webhookSecret", label: "Webhook Secret", type: "secret", required: false },
    ],
  },
  {
    id: "pagalo",
    name: "Pagalo (Guatemala)",
    region: "guatemala",
    wave: 2,
    implemented: false,
    description: "Cobros con tarjeta en Guatemala (GTQ y USD) vía API Pagalo.",
    supportedCurrencies: ["GTQ", "USD"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "idenEmpresa", label: "ID Empresa", type: "text", required: true },
      { key: "token", label: "Token API", type: "secret", required: true },
    ],
  },
  {
    id: "tilopay",
    name: "Tilopay (Guatemala / Centroamérica)",
    region: "guatemala",
    wave: 2,
    implemented: false,
    description: "Procesador regional en Centroamérica con soporte GTQ y USD.",
    supportedCurrencies: ["GTQ", "USD", "CRC", "HNL", "NIO", "PAB"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "apiUser", label: "API User", type: "text", required: true },
      { key: "apiPassword", label: "API Password", type: "secret", required: true },
      { key: "apiKey", label: "API Key", type: "secret", required: true },
    ],
  },
  {
    id: "qpaypro",
    name: "QPayPro (Guatemala)",
    region: "guatemala",
    wave: 2,
    implemented: false,
    description: "Pasarela guatemalteca con VisaCuotas y cobros en GTQ/USD.",
    supportedCurrencies: ["GTQ", "USD"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "publicKey", label: "Public Key", type: "text", required: true },
      { key: "privateKey", label: "Private Key", type: "secret", required: true },
    ],
  },
  {
    id: "cybersource",
    name: "CyberSource / VisaNet-NeoNet (Guatemala)",
    region: "guatemala",
    wave: 2,
    implemented: false,
    description: "Integración bancaria directa en Guatemala (NeoNet / BAC / VisaNet).",
    supportedCurrencies: ["GTQ", "USD"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "merchantId", label: "Merchant ID", type: "text", required: true },
      { key: "keyId", label: "Key ID", type: "text", required: true },
      { key: "sharedSecret", label: "Shared Secret", type: "secret", required: true },
    ],
  },
  {
    id: "conekta",
    name: "Conekta",
    region: "latam",
    wave: 3,
    implemented: false,
    description: "Tarjetas, OXXO Pay y SPEI en México.",
    supportedCurrencies: ["MXN", "USD"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "privateKey", label: "Private Key", type: "secret", required: true },
    ],
  },
  {
    id: "openpay",
    name: "Openpay (BBVA)",
    region: "latam",
    wave: 3,
    implemented: false,
    description: "Cobros con tarjeta, tiendas y transferencias en México/Colombia/Perú.",
    supportedCurrencies: ["MXN", "COP", "PEN", "USD"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "merchantId", label: "Merchant ID", type: "text", required: true },
      { key: "privateKey", label: "Private Key", type: "secret", required: true },
    ],
  },
  {
    id: "payu",
    name: "PayU LatAm",
    region: "latam",
    wave: 3,
    implemented: false,
    description: "Pagos regionales en Colombia, México, Perú, Chile, Argentina y Brasil.",
    supportedCurrencies: ["COP", "MXN", "PEN", "CLP", "ARS", "BRL", "USD"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "apiLogin", label: "API Login", type: "text", required: true },
      { key: "apiKey", label: "API Key", type: "secret", required: true },
      { key: "merchantId", label: "Merchant ID", type: "text", required: true },
    ],
  },
  {
    id: "dlocal",
    name: "dLocal Go",
    region: "latam",
    wave: 3,
    implemented: false,
    description: "Pagos locales multi-país en LatAm y mercados emergentes.",
    supportedCurrencies: ["USD", "GTQ", "MXN", "COP", "BRL", "ARS", "CLP", "PEN"],
    capabilities: {
      oneTime: true,
      subscriptions: true,
      refunds: true,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "apiKey", label: "API Key", type: "text", required: true },
      { key: "secretKey", label: "Secret Key", type: "secret", required: true },
    ],
  },
  {
    id: "crypto",
    name: "Cripto (USDT / USDC / BTC)",
    region: "global",
    wave: 3,
    implemented: false,
    description: "Cobros con stablecoins y Bitcoin vía NOWPayments o BTCPay Server.",
    supportedCurrencies: ["USD", "USDT", "USDC", "BTC"],
    capabilities: {
      oneTime: true,
      subscriptions: false,
      refunds: false,
      webhooks: true,
      manualVerification: false,
    },
    credentialFields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true },
      { key: "ipnSecret", label: "IPN Secret", type: "secret", required: false },
    ],
  },
];

export function registerGatewayAdapter(adapter: PaymentGatewayAdapter): void {
  adapterRegistry.set(adapter.metadata.id, adapter);
}

export function getGatewayAdapter(
  provider: GatewayProviderId,
): PaymentGatewayAdapter | undefined {
  return adapterRegistry.get(provider);
}

export function listImplementedGateways(): GatewayMetadata[] {
  return Array.from(adapterRegistry.values()).map((a) => a.metadata);
}

export function listAllGateways(): GatewayMetadata[] {
  const implemented = listImplementedGateways();
  const implementedIds = new Set(implemented.map((g) => g.id));
  const planned = PLANNED_GATEWAY_CATALOG.filter((g) => !implementedIds.has(g.id));
  return [...implemented, ...planned];
}
