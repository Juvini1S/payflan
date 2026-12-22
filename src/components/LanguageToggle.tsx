"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getClientLocale,
  setClientLocale,
  type AppLocale,
} from "@/lib/i18n";

export function LanguageToggle(props: { initialLocale?: AppLocale }) {
  const router = useRouter();
  const [locale, setLocale] = useState<AppLocale>(props.initialLocale ?? "en");

  useEffect(() => {
    const sync = () => setLocale(getClientLocale());
    sync();
    window.addEventListener("payflan-lang-change", sync);
    return () => window.removeEventListener("payflan-lang-change", sync);
  }, []);

  function switchTo(next: AppLocale) {
    if (next === locale) return;
    setClientLocale(next);
    setLocale(next);
    router.refresh();
  }

  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center rounded-full border border-slate-200 bg-white/90 p-0.5 text-[11px] shadow-2xs"
    >
      <button
        type="button"
        onClick={() => switchTo("en")}
        aria-pressed={locale === "en"}
        className={`rounded-full px-2 py-0.5 font-bold transition ${
          locale === "en"
            ? "bg-emerald-600 text-white"
            : "text-slate-500 hover:text-slate-900"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => switchTo("es")}
        aria-pressed={locale === "es"}
        className={`rounded-full px-2 py-0.5 font-bold transition ${
          locale === "es"
            ? "bg-emerald-600 text-white"
            : "text-slate-500 hover:text-slate-900"
        }`}
      >
        ES
      </button>
    </div>
  );
}
