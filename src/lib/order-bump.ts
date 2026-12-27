import { convertAmountCents, type CurrencyRatesMap } from "./currency";

export interface OrderBumpSnapshot {
  productId: string;
  name: string;
  priceCents: number;
  originalPriceCents: number;
  deliveryType: string;
}

export interface CartItemSnapshot {
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  deliveryType?: string;
}

/**
 * Safely extracts server-recorded multi-item cart snapshot from `orders.customDataJson`.
 */
export function parseCartItemsSnapshot(
  customDataJson: string | null | undefined,
): CartItemSnapshot[] {
  if (!customDataJson) return [];
  try {
    const meta = JSON.parse(customDataJson) as { cart_items?: string };
    if (!meta.cart_items || typeof meta.cart_items !== "string") return [];
    const parsed = JSON.parse(meta.cart_items);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (it): it is CartItemSnapshot =>
          typeof it === "object" &&
          it !== null &&
          typeof (it as CartItemSnapshot).productId === "string" &&
          (it as CartItemSnapshot).productId.trim().length > 0 &&
          typeof (it as CartItemSnapshot).quantity === "number" &&
          (it as CartItemSnapshot).quantity > 0,
      )
      .map((it) => ({
        productId: it.productId,
        name: typeof it.name === "string" ? it.name : "Producto",
        quantity: Math.floor(it.quantity),
        unitPriceCents:
          typeof it.unitPriceCents === "number" && Number.isFinite(it.unitPriceCents)
            ? Math.round(it.unitPriceCents)
            : 0,
        deliveryType: it.deliveryType,
      }));
  } catch {
    return [];
  }
}

/**
 * Safely extracts a server-recorded Order Bump snapshot from `orders.customDataJson`.
 */
export function parseOrderBumpSnapshot(
  customDataJson: string | null | undefined,
): OrderBumpSnapshot | null {
  if (!customDataJson) return null;
  try {
    const meta = JSON.parse(customDataJson) as { order_bump?: string };
    if (!meta.order_bump || typeof meta.order_bump !== "string") return null;
    const parsed = JSON.parse(meta.order_bump) as Partial<OrderBumpSnapshot>;
    if (
      typeof parsed.productId === "string" &&
      parsed.productId.trim().length > 0 &&
      typeof parsed.name === "string" &&
      typeof parsed.priceCents === "number" &&
      Number.isFinite(parsed.priceCents) &&
      parsed.priceCents >= 0
    ) {
      return {
        productId: parsed.productId,
        name: parsed.name,
        priceCents: Math.round(parsed.priceCents),
        originalPriceCents:
          typeof parsed.originalPriceCents === "number" &&
          Number.isFinite(parsed.originalPriceCents)
            ? Math.round(parsed.originalPriceCents)
            : Math.round(parsed.priceCents),
        deliveryType:
          typeof parsed.deliveryType === "string" ? parsed.deliveryType : "mixed",
      };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Computes the original price and special offer price of an Order Bump in `checkoutCurrency`.
 * - If `overridePriceCents` is set on the main product, it is denominated in `mainProductCurrency`.
 * - Otherwise, the bump product's `basePriceCents` (in `bumpProductCurrency`) is used.
 */
export function computeOrderBumpPrices(input: {
  bumpBasePriceCents: number;
  bumpCurrency: string;
  overridePriceCents: number | null | undefined;
  mainProductCurrency: string;
  checkoutCurrency: string;
  storeBaseCurrency: string;
  currencyRates: CurrencyRatesMap;
}): {
  priceCents: number;
  originalPriceCents: number;
  savingsPercent: number;
} {
  const originalPriceCents = convertAmountCents(
    Math.max(0, Math.round(input.bumpBasePriceCents)),
    input.bumpCurrency,
    input.checkoutCurrency,
    input.storeBaseCurrency,
    input.currencyRates,
  );

  const hasOverride =
    input.overridePriceCents !== null &&
    input.overridePriceCents !== undefined &&
    Number.isFinite(input.overridePriceCents) &&
    input.overridePriceCents >= 0;

  const priceCents = hasOverride
    ? convertAmountCents(
        Math.max(0, Math.round(input.overridePriceCents!)),
        input.mainProductCurrency,
        input.checkoutCurrency,
        input.storeBaseCurrency,
        input.currencyRates,
      )
    : originalPriceCents;

  const savingsPercent =
    originalPriceCents > 0 && priceCents < originalPriceCents
      ? Math.round(((originalPriceCents - priceCents) / originalPriceCents) * 100)
      : 0;

  return { priceCents, originalPriceCents, savingsPercent };
}
