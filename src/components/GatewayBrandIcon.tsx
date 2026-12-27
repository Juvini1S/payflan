"use client";

export function getGatewayShortName(
  provider: string,
  displayName?: string,
): string {
  switch (provider) {
    case "whop":
      return "Whop";
    case "paypal":
      return "PayPal";
    case "stripe":
      return "Stripe";
    case "recurrente":
      return "Recurrente";
    case "manual_bank_gt":
      return "Banco GT";
    case "mercadopago":
      return "Mercado Pago";
    case "tilopay":
      return "Tilopay";
    case "pagalo":
      return "Pagalo";
    case "qpaypro":
      return "QPayPro";
    case "cybersource":
      return "CyberSource";
    case "conekta":
      return "Conekta";
    case "openpay":
      return "Openpay";
    case "payu":
      return "PayU";
    case "dlocal":
      return "dLocal";
    case "crypto":
      return "Crypto";
    default:
      return displayName || provider;
  }
}

export function getGatewayHelperText(
  provider: string,
  locale: "en" | "es" = "en",
): string {
  const isEs = locale === "es";
  switch (provider) {
    case "whop":
      return isEs
        ? "Paga con tarjeta, Apple Pay o Link sin salir de esta página."
        : "Pay with card, Apple Pay, or Link without leaving this page.";
    case "paypal":
      return isEs
        ? "Paga con tu cuenta PayPal o tarjeta de débito/crédito."
        : "Pay with your PayPal account or debit/credit card.";
    case "stripe":
      return isEs
        ? "Tarjeta de crédito/débito, Apple Pay y Google Pay en checkout seguro Stripe."
        : "Credit/debit card, Apple Pay, and Google Pay via Stripe secure checkout.";
    case "recurrente":
      return isEs
        ? "Tarjeta local e internacional, Apple Pay y Google Pay (Guatemala) sin salir de aquí."
        : "Local & international cards, Apple Pay, and Google Pay (Guatemala) right here.";
    case "manual_bank_gt":
      return isEs
        ? "Genera tu referencia única para transferencia o depósito bancario en Guatemala."
        : "Generate your unique reference code for a bank transfer or deposit.";
    case "mercadopago":
      return isEs
        ? "Paga con tarjeta, efectivo o saldo de Mercado Pago."
        : "Pay with card, cash, or Mercado Pago balance.";
    case "crypto":
      return isEs
        ? "Pago en criptomonedas con confirmación automática."
        : "Cryptocurrency payment with automatic confirmation.";
    default:
      return isEs
        ? "Checkout seguro PCI-free procesado directamente por la pasarela."
        : "PCI-free secure checkout processed directly by the payment gateway.";
  }
}

export function GatewayBrandIcon({ provider }: { provider: string }) {
  switch (provider) {
    case "whop":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#FA4616] text-white shadow-2xs">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M4.2 7.2h3.1l2.7 5.8 2.8-5.8h3.1l-4.5 9.6H8.6L4.2 7.2zm10.9 0h3.1l-4.4 9.6h-2.3l3.6-9.6z" />
          </svg>
        </span>
      );

    case "paypal":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
          <svg
            viewBox="0 0 24 24"
            className="h-4.5 w-4.5"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M7.3 19.5H4.9c-.4 0-.7-.4-.6-.8L6.8 4.4c.1-.5.5-.9 1-.9h5.8c2.9 0 4.8 1.5 4.3 4.4-.5 3.1-2.8 4.7-6 4.7H9.6l-1 6.1c-.1.5-.5.8-1.3.8z"
              fill="#003087"
            />
            <path
              d="M10.1 20.5H8.1c-.4 0-.6-.3-.5-.7l1.9-11.2c.1-.4.4-.7.9-.7h4.9c2.5 0 4.1 1.2 3.7 3.7-.5 2.7-2.4 4.1-5.1 4.1h-2.1l-.8 4.1c-.1.4-.4.7-.9.7z"
              fill="#0070BA"
            />
          </svg>
        </span>
      );

    case "stripe":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#635BFF] text-[11px] font-black text-white shadow-2xs">
          S
        </span>
      );

    case "recurrente":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#0F766E] text-white shadow-2xs">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" />
            <path d="M20 4v4.5h-4.5" />
            <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" />
          </svg>
        </span>
      );

    case "manual_bank_gt":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white shadow-2xs">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 18h20M12 3l9 5H3l9-5z" />
          </svg>
        </span>
      );

    case "mercadopago":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#009EE3] text-[10px] font-black text-white shadow-2xs">
          MP
        </span>
      );

    case "tilopay":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#0EA5E9] text-[11px] font-black text-white shadow-2xs">
          T
        </span>
      );

    case "pagalo":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#16A34A] text-[11px] font-black text-white shadow-2xs">
          P
        </span>
      );

    case "qpaypro":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#2563EB] text-[11px] font-black text-white shadow-2xs">
          Q
        </span>
      );

    case "cybersource":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#1E3A8A] text-[10px] font-black text-white shadow-2xs">
          CS
        </span>
      );

    case "conekta":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#4F46E5] text-[11px] font-black text-white shadow-2xs">
          C
        </span>
      );

    case "openpay":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#0284C7] text-[11px] font-black text-white shadow-2xs">
          O
        </span>
      );

    case "payu":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#84CC16] text-[10px] font-black text-slate-950 shadow-2xs">
          PU
        </span>
      );

    case "dlocal":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#7C3AED] text-[10px] font-black text-white shadow-2xs">
          dL
        </span>
      );

    case "crypto":
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#F59E0B] text-[11px] font-black text-white shadow-2xs">
          ₿
        </span>
      );

    default:
      return (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-700 text-white shadow-2xs">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <path d="M2 10h20" />
          </svg>
        </span>
      );
  }
}
