export type FeeRegionId = "gt_latam" | "us" | "mx" | "eu" | "global";

export interface FeeRegionOption {
  id: FeeRegionId;
  label: string;
}

export const FEE_REGION_OPTIONS: FeeRegionOption[] = [
  { id: "gt_latam", label: "Guatemala / LatAm" },
  { id: "us", label: "Estados Unidos" },
  { id: "mx", label: "México" },
  { id: "eu", label: "Europa" },
  { id: "global", label: "Global / Internacional" },
];

export interface GatewayFeePreset {
  feePercent: number;
  feeFixed: number; // In the requested store currency units (e.g. 0.39 USD or 2.10 GTQ)
  note: string;
}

/**
 * Auto-detects the merchant's most likely fee region from browser timezone and store currency.
 */
export function detectDefaultFeeRegion(
  storeCurrency?: string | null,
  timeZone?: string | null,
): FeeRegionId {
  const tz = (timeZone || "").toLowerCase();
  const cur = (storeCurrency || "").toUpperCase();

  if (tz.includes("guatemala") || tz.includes("el_salvador") || tz.includes("tegucigalpa") || tz.includes("costa_rica") || tz.includes("panama") || cur === "GTQ") {
    return "gt_latam";
  }
  if (tz.includes("mexico") || tz.includes("monterrey") || tz.includes("cancun") || cur === "MXN") {
    return "mx";
  }
  if (tz.startsWith("europe/") || cur === "EUR" || cur === "GBP") {
    return "eu";
  }
  if (
    tz.includes("new_york") ||
    tz.includes("chicago") ||
    tz.includes("denver") ||
    tz.includes("los_angeles") ||
    tz.includes("phoenix")
  ) {
    return "us";
  }
  if (tz.startsWith("america/")) {
    return "gt_latam";
  }
  return "global";
}

function usdToCurrency(usd: number, storeCurrency: string): number {
  const cur = storeCurrency.toUpperCase();
  if (cur === "GTQ") return Math.round(usd * 7.8 * 100) / 100;
  if (cur === "MXN") return Math.round(usd * 17.5 * 100) / 100;
  if (cur === "EUR") return Math.round(usd * 0.92 * 100) / 100;
  if (cur === "COP") return Math.round(usd * 4000 * 100) / 100;
  return Math.round(usd * 100) / 100;
}

/**
 * Returns recommended pass-through fee presets (grossed up slightly so merchant receives ~100% net)
 * tailored to the gateway provider, merchant region, and store currency.
 */
export function getGatewayFeePreset(
  provider: string,
  region: FeeRegionId,
  storeCurrency = "USD",
): GatewayFeePreset {
  const cur = storeCurrency.toUpperCase();
  const p = provider.toLowerCase();

  if (p === "manual_bank_gt") {
    return { feePercent: 0, feeFixed: 0, note: "Sin comisión bancaria" };
  }

  if (p === "whop") {
    if (region === "us") {
      return {
        feePercent: 3.9,
        feeFixed: usdToCurrency(0.39, cur),
        note: "Whop USA (2.7% + $0.30 + Radar $0.07 + 1% orquestación)",
      };
    }
    return {
      feePercent: 5.5,
      feeFixed: usdToCurrency(0.39, cur),
      note: "Whop Internacional (2.7% + $0.30 + Radar $0.07 + 1.5% int. + 1% orq.)",
    };
  }

  if (p === "paypal") {
    if (region === "us") {
      return {
        feePercent: 3.6,
        feeFixed: usdToCurrency(0.51, cur),
        note: "PayPal USA (3.49% + $0.49)",
      };
    }
    if (region === "eu") {
      return {
        feePercent: 3.5,
        feeFixed: usdToCurrency(0.37, cur),
        note: "PayPal Europa (~3.4% + €0.35)",
      };
    }
    return {
      feePercent: 5.7,
      feeFixed: usdToCurrency(0.32, cur),
      note: "PayPal LatAm / Internacional (5.4% + $0.30)",
    };
  }

  if (p === "stripe") {
    if (region === "us") {
      return {
        feePercent: 3.0,
        feeFixed: usdToCurrency(0.31, cur),
        note: "Stripe USA (2.9% + $0.30)",
      };
    }
    if (region === "mx") {
      return {
        feePercent: 3.75,
        feeFixed: cur === "MXN" ? 3.15 : usdToCurrency(0.2, cur),
        note: "Stripe México (3.6% + MXN $3.00)",
      };
    }
    if (region === "eu") {
      return {
        feePercent: 2.6,
        feeFixed: usdToCurrency(0.27, cur),
        note: "Stripe Europa (~2.5% + €0.25)",
      };
    }
    return {
      feePercent: 4.1,
      feeFixed: usdToCurrency(0.32, cur),
      note: "Stripe Internacional (3.9% + $0.30)",
    };
  }

  if (p === "recurrente") {
    return {
      feePercent: 4.7,
      feeFixed: cur === "GTQ" ? 2.1 : usdToCurrency(0.27, cur),
      note: "Recurrente GT (4.5% + Q2.00)",
    };
  }

  if (p === "mercadopago") {
    if (region === "mx") {
      return {
        feePercent: 3.65,
        feeFixed: cur === "MXN" ? 4.2 : usdToCurrency(0.25, cur),
        note: "Mercado Pago MX (3.49% + MXN $4.00)",
      };
    }
    return {
      feePercent: 4.2,
      feeFixed: usdToCurrency(0.25, cur),
      note: "Mercado Pago LatAm (~4.0% + fijo)",
    };
  }

  if (p === "tilopay" || p === "pagalo" || p === "qpaypro" || p === "cybersource") {
    return {
      feePercent: 4.2,
      feeFixed: cur === "GTQ" ? 2.0 : usdToCurrency(0.26, cur),
      note: "Tarifa estándar Centroamérica / GT (~4.0% + fijo)",
    };
  }

  if (p === "conekta" || p === "openpay") {
    return {
      feePercent: 3.55,
      feeFixed: cur === "MXN" ? 3.1 : usdToCurrency(0.2, cur),
      note: "Tarifa estándar México (~3.4% + MXN $3.00)",
    };
  }

  if (p === "payu" || p === "dlocal") {
    return {
      feePercent: 4.0,
      feeFixed: usdToCurrency(0.3, cur),
      note: "Tarifa estándar LatAm (~3.8% + $0.30)",
    };
  }

  if (p === "crypto") {
    return {
      feePercent: 1.0,
      feeFixed: 0,
      note: "NOWPayments Cripto (0.5%–1.0%)",
    };
  }

  return {
    feePercent: 3.5,
    feeFixed: usdToCurrency(0.3, cur),
    note: "Tarifa estándar sugerida",
  };
}
