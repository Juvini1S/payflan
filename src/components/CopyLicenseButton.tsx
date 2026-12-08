"use client";

import { useState } from "react";

export function CopyLicenseButton(props: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(props.value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored if clipboard API unavailable
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="shrink-0 rounded-lg border border-teal-200/80 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 shadow-2xs transition hover:border-teal-300 hover:bg-teal-50"
    >
      {copied ? "✓ Copiado" : props.label || "Copiar"}
    </button>
  );
}
