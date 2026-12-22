import "server-only";

import { cookies } from "next/headers";
import { LOCALE_COOKIE_NAME, normalizeLocale, type AppLocale } from "./i18n";

export async function getServerLocale(): Promise<AppLocale> {
  try {
    const store = await cookies();
    return normalizeLocale(store.get(LOCALE_COOKIE_NAME)?.value);
  } catch {
    return "en";
  }
}
