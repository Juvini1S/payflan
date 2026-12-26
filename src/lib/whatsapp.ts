import type { AppLocale } from "./i18n";

/**
 * Strips formatting from a phone number and validates E.164 digit length (7..15 digits).
 * Returns digits-only string (e.g. "50255551234") or null if invalid/empty.
 */
export function normalizeWhatsAppNumber(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  // Strip common international dialing prefix "00" if user typed e.g. 00502...
  if (digits.startsWith("00") && digits.length >= 10) {
    digits = digits.slice(2);
  }
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

/**
 * Builds a universal https://wa.me/<digits>?text=<encoded> link.
 * Returns null when the phone number is missing or invalid.
 */
export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message?: string | null,
): string | null {
  const digits = normalizeWhatsAppNumber(phone);
  if (!digits) return null;
  const cleanText = (message || "").trim().slice(0, 600);
  if (!cleanText) return `https://wa.me/${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(cleanText)}`;
}

export function buildStorefrontWhatsAppMessage(
  storeName: string,
  customGreeting?: string | null,
  locale: AppLocale = "es",
): string {
  const custom = customGreeting?.trim();
  if (custom) return custom;
  return locale === "es"
    ? `Hola ${storeName}, estoy viendo su tienda y tengo una consulta.`
    : `Hi ${storeName}, I'm browsing your store and have a quick question.`;
}

export function buildProductWhatsAppMessage(input: {
  storeName: string;
  productName: string;
  variantName?: string | null;
  formattedPrice: string;
  locale?: AppLocale;
}): string {
  const item = input.variantName
    ? `${input.productName} (${input.variantName})`
    : input.productName;
  return (input.locale ?? "es") === "es"
    ? `Hola ${input.storeName}, tengo una duda sobre "${item}" (${input.formattedPrice}).`
    : `Hi ${input.storeName}, I have a question about "${item}" (${input.formattedPrice}).`;
}

export function buildBankProofWhatsAppMessage(input: {
  storeName: string;
  orderNumber: string;
  productName?: string | null;
  formattedTotal: string;
  referenceCode?: string | null;
  locale?: AppLocale;
}): string {
  const isEs = (input.locale ?? "es") === "es";
  const refPart = input.referenceCode ? ` (Ref: ${input.referenceCode})` : "";
  const prodPart = input.productName ? ` — ${input.productName}` : "";
  return isEs
    ? `Hola ${input.storeName}, acabo de realizar la transferencia de mi orden ${input.orderNumber}${refPart} por ${input.formattedTotal}${prodPart}. Adjunto mi comprobante:`
    : `Hi ${input.storeName}, I just completed the bank transfer for order ${input.orderNumber}${refPart} (${input.formattedTotal}${prodPart}). Attaching my receipt:`;
}

export function buildOrderSupportWhatsAppMessage(input: {
  storeName: string;
  orderNumber: string;
  locale?: AppLocale;
}): string {
  return (input.locale ?? "es") === "es"
    ? `Hola ${input.storeName}, necesito ayuda con mi orden ${input.orderNumber}.`
    : `Hi ${input.storeName}, I need help with my order ${input.orderNumber}.`;
}

export function buildMerchantToBuyerWhatsAppMessage(input: {
  storeName: string;
  customerName?: string | null;
  orderNumber: string;
  status: string;
  shippingStatus?: string | null;
  trackingCarrier?: string | null;
  trackingNumber?: string | null;
}): string {
  const greeting = input.customerName?.trim()
    ? `Hola ${input.customerName.trim()}`
    : "Hola";

  if (input.shippingStatus === "shipped") {
    const carrierPart = input.trackingCarrier
      ? ` vía ${input.trackingCarrier}`
      : "";
    const trackPart = input.trackingNumber
      ? ` · Guía: ${input.trackingNumber}`
      : "";
    return `${greeting}, te escribimos de ${input.storeName}. Tu pedido ${input.orderNumber} ya fue enviado${carrierPart}${trackPart}.`;
  }
  if (input.shippingStatus === "delivered") {
    return `${greeting}, te escribimos de ${input.storeName}. Tu pedido ${input.orderNumber} figura como entregado. ¡Gracias por tu compra!`;
  }
  if (input.status === "awaiting_verification") {
    return `${greeting}, te escribimos de ${input.storeName}. Recibimos tu orden ${input.orderNumber} y estamos validando tu comprobante bancario.`;
  }
  return `${greeting}, te escribimos de ${input.storeName} respecto a tu orden ${input.orderNumber}.`;
}
