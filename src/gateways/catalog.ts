import { cyberSourceGateway } from "./cybersource";
import { manualBankGtGateway } from "./manual-bank-gt";
import { mercadoPagoGateway } from "./mercadopago";
import { pagaloGateway } from "./pagalo";
import { paypalGateway } from "./paypal";
import { qpayProGateway } from "./qpaypro";
import { recurrenteGateway } from "./recurrente";
import { stripeGateway } from "./stripe";
import { tilopayGateway } from "./tilopay";
import type {
  GatewayMetadata,
  GatewayProviderId,
  PaymentGatewayAdapter,
} from "./types";

const adapterRegistry = new Map<GatewayProviderId, PaymentGatewayAdapter>([
  // Wave 1 (Global + Guatemala core)
  ["stripe", stripeGateway],
  ["paypal", paypalGateway],
  ["recurrente", recurrenteGateway],
  ["manual_bank_gt", manualBankGtGateway],
  // Wave 2 (Guatemala + LatAm)
  ["mercadopago", mercadoPagoGateway],
  ["tilopay", tilopayGateway],
  ["pagalo", pagaloGateway],
  ["qpaypro", qpayProGateway],
  ["cybersource", cyberSourceGateway],
]);

/**
 * Planned Wave 3 gateway catalog definitions.
 */
export const PLANNED_GATEWAY_CATALOG: GatewayMetadata[] = [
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
    description:
      "Cobros con tarjeta, tiendas y transferencias en México/Colombia/Perú.",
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
    description:
      "Pagos regionales en Colombia, México, Perú, Chile, Argentina y Brasil.",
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
    supportedCurrencies: [
      "USD",
      "GTQ",
      "MXN",
      "COP",
      "BRL",
      "ARS",
      "CLP",
      "PEN",
    ],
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
    description:
      "Cobros con stablecoins y Bitcoin vía NOWPayments o BTCPay Server.",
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
      {
        key: "ipnSecret",
        label: "IPN Secret",
        type: "secret",
        required: false,
      },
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
  const planned = PLANNED_GATEWAY_CATALOG.filter(
    (g) => !implementedIds.has(g.id),
  );
  return [...implemented, ...planned];
}
