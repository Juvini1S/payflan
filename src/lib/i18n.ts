export type AppLocale = "en" | "es";

export const LOCALE_COOKIE_NAME = "payflan_lang";

export function normalizeLocale(raw: string | null | undefined): AppLocale {
  return raw?.trim().toLowerCase() === "es" ? "es" : "en";
}

export function getClientLocale(): AppLocale {
  if (typeof document !== "undefined") {
    const match = document.cookie.match(/(?:^|;\s*)payflan_lang=(en|es)(?:;|$)/i);
    if (match?.[1]) return normalizeLocale(match[1]);
  }
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(LOCALE_COOKIE_NAME);
      if (saved) return normalizeLocale(saved);
    } catch {
      // Ignore storage errors
    }
  }
  return "en";
}

export function setClientLocale(locale: AppLocale): void {
  if (typeof document !== "undefined") {
    document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
    document.documentElement.lang = locale;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LOCALE_COOKIE_NAME, locale);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent("payflan-lang-change", { detail: locale }));
  }
}

export function tLocale<T>(locale: AppLocale, en: T, es: T): T {
  return locale === "es" ? es : en;
}

/**
 * Supports optional bilingual product/store descriptions without extra DB columns.
 * Format: "<English text>\n---es---\n<Spanish text>"
 * Plain text without the separator is returned as-is in both languages.
 */
export function localizeBilingualText(
  raw: string | null | undefined,
  locale: AppLocale = "en",
): string {
  const text = (raw || "").trim();
  if (!text) return "";
  const match = text.match(/^(.*?)\r?\n?\s*---es---\s*\r?\n?([\s\S]*)$/i);
  if (!match) return text;
  const enPart = match[1].trim();
  const esPart = match[2].trim();
  if (locale === "es") return esPart || enPart;
  return enPart || esPart;
}

/**
 * Localizes short merchant labels (variant names, billing summaries, extra-seat labels)
 * supporting `---es---` plus translating common built-in PayFlan Spanish/English presets.
 */
export function localizeCommonLabel(
  raw: string | null | undefined,
  locale: AppLocale = "en",
): string {
  const base = localizeBilingualText(raw, locale);
  if (!base) return "";
  // If user explicitly provided bilingual text with ---es---, trust it verbatim
  if ((raw || "").includes("---es---")) return base;

  if (locale === "en") {
    return base
      .replace(/\bCuentas extra\b/gi, "Extra seats")
      .replace(/\bAsientos extra\b/gi, "Extra seats")
      .replace(/\bMensual\b/gi, "Monthly")
      .replace(/\bAnual\b/gi, "Annual")
      .replace(/\bVitalicia\b/gi, "Lifetime")
      .replace(/\bVitalicio\b/gi, "Lifetime")
      .replace(/\bPago único\b/gi, "One-time")
      .replace(/\b(\d+)\s+meses gratis\b/gi, "$1 months free")
      .replace(/\b1\s+mes gratis\b/gi, "1 month free")
      .replace(/\bRenovación cada mes\b/gi, "Billed monthly")
      .replace(/\bRenovación mensual\b/gi, "Billed monthly")
      .replace(/\bRenovación anual\b/gi, "Billed yearly")
      .replace(/\bAhorra\s+(\d+)\s+meses\b/gi, "Save $1 months")
      .replace(/\b(\d+)\s+cuentas base\b/gi, "$1 base seats")
      .replace(/\b(\d+)\s+asientos base\b/gi, "$1 base seats")
      .replace(/\bcuentas ilimitadas\b/gi, "unlimited seats")
      .replace(/\basientos ilimitados\b/gi, "unlimited seats");
  }

  return base
    .replace(/\bExtra seats?\b/gi, "Cuentas extra")
    .replace(/\bMonthly\b/gi, "Mensual")
    .replace(/\bAnnual\b/gi, "Anual")
    .replace(/\bYearly\b/gi, "Anual")
    .replace(/\bLifetime\b/gi, "Vitalicia");
}

/**
 * Parses Google Translate GTX JSON payload:
 * `[ [ ["translated seg", "orig seg", ...], ... ], null, "es", ... ]`
 */
export function parseGtxTranslatePayload(raw: unknown): {
  translatedText: string;
  sourceLocale: string | null;
} | null {
  if (!Array.isArray(raw) || !Array.isArray(raw[0])) return null;
  const segments: string[] = [];
  for (const part of raw[0]) {
    if (Array.isArray(part) && typeof part[0] === "string") {
      segments.push(part[0]);
    }
  }
  const translatedText = segments.join("").trim();
  if (!translatedText) return null;
  const sourceLocale =
    typeof raw[2] === "string" && raw[2].trim()
      ? raw[2].trim().toLowerCase()
      : null;
  return { translatedText, sourceLocale };
}
