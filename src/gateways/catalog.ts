import { conektaGateway } from "./conekta";
import { cryptoGateway } from "./crypto";
import { cyberSourceGateway } from "./cybersource";
import { dlocalGateway } from "./dlocal";
import { manualBankGtGateway } from "./manual-bank-gt";
import { mercadoPagoGateway } from "./mercadopago";
import { openpayGateway } from "./openpay";
import { pagaloGateway } from "./pagalo";
import { paypalGateway } from "./paypal";
import { payuGateway } from "./payu";
import { qpayProGateway } from "./qpaypro";
import { recurrenteGateway } from "./recurrente";
import { stripeGateway } from "./stripe";
import { tilopayGateway } from "./tilopay";
import { whopGateway } from "./whop";
import type {
  GatewayMetadata,
  GatewayProviderId,
  PaymentGatewayAdapter,
} from "./types";

const adapterRegistry = new Map<GatewayProviderId, PaymentGatewayAdapter>([
  // Wave 1 (Global + Guatemala core)
  ["stripe", stripeGateway],
  ["paypal", paypalGateway],
  ["whop", whopGateway],
  ["recurrente", recurrenteGateway],
  ["manual_bank_gt", manualBankGtGateway],
  // Wave 2 (Guatemala + LatAm)
  ["mercadopago", mercadoPagoGateway],
  ["tilopay", tilopayGateway],
  ["pagalo", pagaloGateway],
  ["qpaypro", qpayProGateway],
  ["cybersource", cyberSourceGateway],
  // Wave 3 (LatAm Enterprise + Crypto)
  ["conekta", conektaGateway],
  ["openpay", openpayGateway],
  ["payu", payuGateway],
  ["dlocal", dlocalGateway],
  ["crypto", cryptoGateway],
]);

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
  return listImplementedGateways();
}
