"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "payments-theme";
const THEME_EVENT = "payments-theme-change";

function readInitialDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

function applyTheme(dark: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  try {
    localStorage.setItem(STORAGE_KEY, dark ? "dark" : "light");
  } catch {
    // Ignore private-mode storage errors
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { dark } }));
}

export function ThemeToggle(props: {
  locale?: "es" | "en";
  variant?: "icon" | "switch";
  className?: string;
}) {
  const isEs = props.locale === "es";
  const variant = props.variant ?? "icon";
  const [dark, setDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setDark(readInitialDark());
    setMounted(true);

    function onThemeChange(event: Event) {
      const custom = event as CustomEvent<{ dark?: boolean }>;
      if (typeof custom.detail?.dark === "boolean") {
        setDark(custom.detail.dark);
      } else {
        setDark(readInitialDark());
      }
    }

    window.addEventListener(THEME_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_EVENT, onThemeChange);
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    applyTheme(next);
  }

  if (variant === "switch") {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={mounted ? dark : false}
        onClick={toggle}
        className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 ${props.className ?? ""}`}
      >
        <span className="flex items-center gap-2">
          {mounted && dark ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4 w-4 text-emerald-400"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 12.79A9 9 0 1111.21 3a7 7 0 009.79 9.79z"
              />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4 w-4 text-emerald-600"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364 6.364l-1.414-1.414M7.05 7.05L5.636 5.636m12.728 0l-1.414 1.414M7.05 16.95l-1.414 1.414M16 12a4 4 0 11-8 0 4 4 0 018 0z"
              />
            </svg>
          )}
          <span>{isEs ? "Modo noche" : "Dark mode"}</span>
        </span>
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            mounted && dark ? "bg-emerald-500" : "bg-slate-200"
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full shadow-xs transition-transform ${
              mounted && dark ? "translate-x-4.5" : "translate-x-0.5"
            }`}
            style={{ backgroundColor: "#ffffff" }}
          />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={
        mounted && dark
          ? isEs
            ? "Cambiar a modo claro"
            : "Switch to light mode"
          : isEs
            ? "Cambiar a modo noche"
            : "Switch to dark mode"
      }
      title={
        mounted && dark
          ? isEs
            ? "Modo claro"
            : "Light mode"
          : isEs
            ? "Modo noche"
            : "Dark mode"
      }
      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-[0_1px_1px_rgba(9,9,11,0.03)] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-700 ${props.className ?? ""}`}
    >
      {mounted && dark ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="h-4 w-4 text-emerald-400"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364 6.364l-1.414-1.414M7.05 7.05L5.636 5.636m12.728 0l-1.414 1.414M7.05 16.95l-1.414 1.414M16 12a4 4 0 11-8 0 4 4 0 018 0z"
          />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="h-4 w-4"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 12.79A9 9 0 1111.21 3a7 7 0 009.79 9.79z"
          />
        </svg>
      )}
    </button>
  );
}
