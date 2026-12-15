export interface CouponInput {
  type: "percent" | "fixed";
  value: number; // percent 1..100 or fixed cents
  currency?: string | null;
  productId?: string | null;
  maxUses?: number | null;
  usedCount: number;
  startsAt?: string | null;
  expiresAt?: string | null;
  active: boolean;
}

export interface PriceCalculationInput {
  pricingModel: "one_time" | "subscription" | "pwyw";
  basePriceCents: number;
  minPriceCents?: number;
  customAmountCents?: number;
  currency: string;
  extraSeats?: number;
  extraSeatPriceCents?: number;
  allowExtraSeats?: boolean;
  coupon?: CouponInput | null;
  productId: string;
  now?: Date;
}

export interface PriceCalculationResult {
  unitPriceCents: number;
  extraSeatsTotalCents: number;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  currency: string;
  couponApplied: boolean;
  couponError?: string;
}

export function calculateCheckoutPrice(
  input: PriceCalculationInput,
): PriceCalculationResult {
  const now = input.now ?? new Date();
  const currency = input.currency.toUpperCase();

  let unitPriceCents = Math.max(0, Math.round(input.basePriceCents));
  if (input.pricingModel === "pwyw") {
    const minCents = Math.max(0, Math.round(input.minPriceCents ?? 0));
    const chosen = Math.round(input.customAmountCents ?? unitPriceCents);
    if (chosen < minCents) {
      throw new Error(`Amount must be at least ${minCents} cents.`);
    }
    unitPriceCents = chosen;
  }

  const extraSeats = input.allowExtraSeats
    ? Math.max(0, Math.floor(input.extraSeats ?? 0))
    : 0;
  const extraSeatsTotalCents =
    extraSeats * Math.max(0, Math.round(input.extraSeatPriceCents ?? 0));

  const subtotalCents = unitPriceCents + extraSeatsTotalCents;

  let discountCents = 0;
  let couponApplied = false;
  let couponError: string | undefined;

  if (input.coupon) {
    const c = input.coupon;
    if (!c.active) {
      couponError = "Coupon is inactive.";
    } else if (c.productId && c.productId !== input.productId) {
      couponError = "Coupon does not apply to this product.";
    } else if (c.maxUses !== null && c.maxUses !== undefined && c.usedCount >= c.maxUses) {
      couponError = "Coupon usage limit reached.";
    } else if (c.startsAt && new Date(c.startsAt).getTime() > now.getTime()) {
      couponError = "Coupon is not active yet.";
    } else if (c.expiresAt && new Date(c.expiresAt).getTime() <= now.getTime()) {
      couponError = "Coupon has expired.";
    } else if (
      c.type === "fixed" &&
      c.currency &&
      c.currency.toUpperCase() !== currency
    ) {
      couponError = `Coupon is only valid for ${c.currency.toUpperCase()}.`;
    } else {
      couponApplied = true;
      if (c.type === "percent") {
        const clampedPct = Math.min(100, Math.max(0, c.value));
        discountCents = Math.round((subtotalCents * clampedPct) / 100);
      } else {
        discountCents = Math.min(subtotalCents, Math.max(0, Math.round(c.value)));
      }
    }
  }

  const totalCents = Math.max(0, subtotalCents - discountCents);

  return {
    unitPriceCents,
    extraSeatsTotalCents,
    subtotalCents,
    discountCents,
    totalCents,
    currency,
    couponApplied,
    couponError,
  };
}

/**
 * Validates an optional checkout return URL against a store's allowlist
 * (supports exact domains and `*.example.com` wildcards).
 */
export function validateReturnUrl(
  candidate: string | null | undefined,
  allowedDomains: string[],
  allowLocalhost = false,
): string | null {
  if (!candidate) return null;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) return null;
  const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(allowLocalhost && isLocal && parsed.protocol === "http:")) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const matched = allowedDomains.some((pattern) => {
    const clean = pattern.trim().toLowerCase();
    if (!clean) return false;
    if (clean.startsWith("*.")) {
      const suffix = clean.slice(2);
      return host === suffix || host.endsWith(`.${suffix}`);
    }
    return host === clean;
  });

  return matched ? parsed.toString() : null;
}

export function formatMoney(cents: number, currency: string): string {
  const code = (currency || "USD").trim().toUpperCase();
  const amount = cents / 100;
  try {
    const formatted = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
    return `${code} ${formatted}`;
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

export interface GatewayFeeConfig {
  /** Percentage fee passed to buyer, e.g. 2.7 for 2.7% (0..25). */
  feePercent: number;
  /** Fixed fee in cents of the store's default currency, e.g. 30 for $0.30. */
  feeFixedCents: number;
}

export function parseGatewayFeeConfig(publicConfig: unknown): GatewayFeeConfig {
  if (!publicConfig || typeof publicConfig !== "object") {
    return { feePercent: 0, feeFixedCents: 0 };
  }
  const obj = publicConfig as Record<string, unknown>;
  const rawPct = Number(obj.feePercent);
  const rawFixed = Number(obj.feeFixedCents);
  const feePercent =
    Number.isFinite(rawPct) && rawPct > 0 ? Math.min(25, Math.round(rawPct * 100) / 100) : 0;
  const feeFixedCents =
    Number.isFinite(rawFixed) && rawFixed > 0 ? Math.min(100_000, Math.round(rawFixed)) : 0;
  return { feePercent, feeFixedCents };
}

export function calculateGatewayFeeCents(
  baseTotalCents: number,
  fee: GatewayFeeConfig,
): number {
  if (baseTotalCents <= 0) return 0;
  const pct = Number.isFinite(fee.feePercent) && fee.feePercent > 0 ? Math.min(25, fee.feePercent) : 0;
  const fixed = Number.isFinite(fee.feeFixedCents) && fee.feeFixedCents > 0 ? Math.round(fee.feeFixedCents) : 0;
  if (pct === 0 && fixed === 0) return 0;
  return Math.round((baseTotalCents * pct) / 100) + fixed;
}
