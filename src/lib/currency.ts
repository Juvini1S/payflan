/**
 * Multi-currency conversion helpers for self-hosted checkout.
 * `rates` maps target 3-letter ISO currency codes to how many units of that currency
 * equal 1 unit of `storeBaseCurrency`.
 * Example: if storeBaseCurrency = "USD" and rates = { GTQ: 7.8 }, then $5.00 -> Q39.00.
 */

export type CurrencyRatesMap = Record<string, number>;

export function parseCurrencyRates(rawJson: string | null | undefined): CurrencyRatesMap {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const clean: CurrencyRatesMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      const code = k.trim().toUpperCase();
      const rate = Number(v);
      if (/^[A-Z]{3}$/.test(code) && Number.isFinite(rate) && rate > 0) {
        clean[code] = rate;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function getAvailableCheckoutCurrencies(
  productCurrency: string,
  storeBaseCurrency: string,
  rates: CurrencyRatesMap,
): string[] {
  const prod = productCurrency.trim().toUpperCase();
  const base = storeBaseCurrency.trim().toUpperCase();
  const set = new Set<string>([prod]);
  if (Object.keys(rates).length > 0) {
    set.add(base);
    for (const code of Object.keys(rates)) {
      set.add(code.toUpperCase());
    }
  }
  return Array.from(set);
}

export function convertAmountCents(
  amountCents: number,
  fromCurrency: string,
  toCurrency: string,
  storeBaseCurrency: string,
  rates: CurrencyRatesMap,
): number {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();
  const base = storeBaseCurrency.trim().toUpperCase();
  if (from === to || amountCents === 0) return amountCents;

  // Build multiplier relative to storeBaseCurrency (base = 1)
  const rateOf = (cur: string): number | null => {
    if (cur === base) return 1;
    const r = rates[cur];
    return Number.isFinite(r) && r > 0 ? r : null;
  };

  const fromRate = rateOf(from);
  const toRate = rateOf(to);
  if (!fromRate || !toRate) {
    return amountCents;
  }

  return Math.round((amountCents / fromRate) * toRate);
}
