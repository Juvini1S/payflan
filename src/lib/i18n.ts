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
