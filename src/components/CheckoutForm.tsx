"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { BankAccountInstruction } from "@/gateways/types";
import {
  convertAmountCents,
  getAvailableCheckoutCurrencies,
  type CurrencyRatesMap,
} from "@/lib/currency";
import { calculateGatewayFeeCents, formatMoney } from "@/lib/pricing";
import { computeOrderBumpPrices } from "@/lib/order-bump";
import {
  localizeBilingualText,
  localizeCommonLabel,
  type AppLocale,
} from "@/lib/i18n";
import {
  buildBankProofWhatsAppMessage,
  buildProductWhatsAppMessage,
  buildWhatsAppUrl,
} from "@/lib/whatsapp";
import {
  GatewayBrandIcon,
  getGatewayHelperText,
  getGatewayShortName,
} from "./GatewayBrandIcon";
import { WhatsAppIcon } from "./WhatsAppIcon";
import { PayPalSmartButton } from "./PayPalSmartButton";
import { RecurrenteEmbeddedCheckout } from "./RecurrenteEmbeddedCheckout";
import { WhopEmbeddedCheckout } from "./WhopEmbeddedCheckout";

interface PreviewPricing {
  unitPriceCents: number;
  extraSeatsTotalCents: number;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  currency: string;
  couponApplied: boolean;
}

const PAYPAL_SUPPORTED_CURRENCIES = new Set([
  "USD",
  "EUR",
  "MXN",
  "CAD",
  "GBP",
  "BRL",
]);

export function CheckoutForm(props: {
  locale?: AppLocale;
  embedMode?: boolean;
  storeId: string;
  storeName: string;
  storeColor: string;
  storeBaseCurrency: string;
  storeWhatsAppNumber?: string | null;
  storeCollectTaxId?: boolean;
  storeFreeShippingThresholdCents?: number | null;
  currencyRates: CurrencyRatesMap;
  product: {
    id: string;
    name: string;
    description: string;
    coverUrl: string | null;
    deliveryType: string;
    stockQuantity?: number | null;
    shippingCents?: number;
    licenseEnabled: boolean;
    baseSeatLimit: number | null;
    pricingModel: "one_time" | "subscription" | "pwyw";
    billingInterval: string | null;
    basePriceCents: number;
    compareAtPriceCents?: number | null;
    minPriceCents: number;
    currency: string;
    allowExtraSeats: boolean;
    maxExtraSeats: number | null;
    extraSeatPriceCents: number;
    extraSeatLabel: string;
  };
  variants: Array<{
    id: string;
    name: string;
    description: string;
    priceCents: number;
    currency: string;
    billingInterval?: string | null;
  }>;
  gateways: Array<{
    provider: string;
    displayName: string;
    mode: string;
    feePercent?: number;
    feeFixedCents?: number;
  }>;
  paypalClientId?: string;
  prefillEmail: string;
  preselectedVariantId: string;
  initialCurrency?: string;
  initialExtraSeats?: number;
  renewLicense?: {
    id: string;
    licenseKey: string;
    expiresAt: string | null;
    seatLimit: number | null;
  };
  orderBump?: {
    productId: string;
    name: string;
    description: string;
    headline: string;
    coverUrl: string | null;
    deliveryType: string;
    shippingCents: number;
    basePriceCents: number;
    currency: string;
    overridePriceCents: number | null;
  };
  reviewsSummary?: {
    stats: { average: number; count: number } | null;
    reviews: Array<{
      id: string;
      authorName: string;
      rating: number;
      comment: string;
      createdAt: string;
    }>;
  };
}) {
  const isEs = props.locale === "es";
  const router = useRouter();
  const [email, setEmail] = useState(props.prefillEmail);
  const [name, setName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [taxName, setTaxName] = useState("");
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [includeOrderBump, setIncludeOrderBump] = useState(false);
  const [variantId, setVariantId] = useState(props.preselectedVariantId);
  const availableCurrencies = getAvailableCheckoutCurrencies(
    props.product.currency,
    props.storeBaseCurrency,
    props.currencyRates,
  );
  const [selectedCurrency, setSelectedCurrency] = useState(() => {
    const requested = props.initialCurrency?.trim().toUpperCase();
    if (requested && availableCurrencies.includes(requested)) return requested;
    return props.product.currency.toUpperCase();
  });
  const [showCouponInput, setShowCouponInput] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [preview, setPreview] = useState<PreviewPricing | null>(null);
  const [extraSeats, setExtraSeats] = useState(
    Math.max(0, props.initialExtraSeats ?? 0),
  );
  const isPhysical = props.product.deliveryType === "physical";
  const isOutOfStock =
    isPhysical &&
    props.product.stockQuantity !== null &&
    props.product.stockQuantity !== undefined &&
    props.product.stockQuantity <= 0;
  const maxPhysicalQty =
    isPhysical &&
    props.product.stockQuantity !== null &&
    props.product.stockQuantity !== undefined
      ? Math.max(1, props.product.stockQuantity)
      : 50;
  const [quantity, setQuantity] = useState(1);
  const [shipFullName, setShipFullName] = useState("");
  const [shipPhone, setShipPhone] = useState("");
  const [shipAddress, setShipAddress] = useState("");
  const [shipCity, setShipCity] = useState("");
  const [shipNotes, setShipNotes] = useState("");
  const [customAmount, setCustomAmount] = useState(
    (props.product.basePriceCents / 100).toFixed(2),
  );
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [error, setError] = useState("");
  const orderedGateways = useMemo(() => {
    const priority: Record<string, number> = {
      whop: 1,
      paypal: 2,
      recurrente: 3,
      stripe: 4,
      mercadopago: 5,
      manual_bank_gt: 99,
    };
    return [...props.gateways].sort(
      (a, b) => (priority[a.provider] ?? 50) - (priority[b.provider] ?? 50),
    );
  }, [props.gateways]);
  const [selectedProvider, setSelectedProvider] = useState<string>(
    () => orderedGateways[0]?.provider ?? "",
  );
  const [embeddedRecurrente, setEmbeddedRecurrente] = useState<{
    orderId: string;
    checkoutUrl: string;
    fingerprint: string;
  } | null>(null);
  const [embeddedWhop, setEmbeddedWhop] = useState<{
    orderId: string;
    sessionId: string;
    planId?: string;
    checkoutUrl: string;
    mode: "sandbox" | "live";
    fingerprint: string;
  } | null>(null);

  // Manual Guatemala bank transfer state
  const [manualOrder, setManualOrder] = useState<{
    orderId: string;
    orderNumber?: string;
    referenceCode: string;
    amountCents: number;
    currency: string;
    bankAccounts: BankAccountInstruction[];
    notes?: string;
    fingerprint: string;
  } | null>(null);
  const [proofRef, setProofRef] = useState("");
  const [proofSubmitted, setProofSubmitted] = useState(false);
  const lastAutoAttemptRef = useRef<string>("");

  const selectedVariant = props.variants.find((v) => v.id === variantId);
  const sourceCurrency = (
    selectedVariant?.currency ?? props.product.currency
  ).toUpperCase();
  const activeCurrency = preview?.currency ?? selectedCurrency;
  const activeBillingInterval = selectedVariant
    ? (selectedVariant.billingInterval ?? null)
    : props.product.billingInterval;
  const isRecurringSelection =
    props.product.pricingModel === "subscription" &&
    activeBillingInterval !== null;
  const effectiveOrderBump =
    props.orderBump && !isRecurringSelection ? props.orderBump : null;
  const bumpSelected = Boolean(effectiveOrderBump && includeOrderBump);
  const bumpPrices = effectiveOrderBump
    ? computeOrderBumpPrices({
        bumpBasePriceCents: effectiveOrderBump.basePriceCents,
        bumpCurrency: effectiveOrderBump.currency,
        overridePriceCents: effectiveOrderBump.overridePriceCents,
        mainProductCurrency: props.product.currency,
        checkoutCurrency: selectedCurrency,
        storeBaseCurrency: props.storeBaseCurrency,
        currencyRates: props.currencyRates,
      })
    : null;
  const activeOrderBumpCents =
    bumpSelected && bumpPrices ? bumpPrices.priceCents : 0;
  const isBumpPhysical = Boolean(
    bumpSelected && effectiveOrderBump?.deliveryType === "physical",
  );
  const requiresShipping = isPhysical || isBumpPhysical;

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const isShippingValid =
    !requiresShipping ||
    (shipFullName.trim().length >= 2 &&
      shipPhone.trim().length >= 6 &&
      shipAddress.trim().length >= 4 &&
      shipCity.trim().length >= 2);
  const checkoutFingerprint = `${variantId}|${extraSeats}|${quantity}|${appliedCoupon ?? ""}|${selectedCurrency}|${props.product.pricingModel === "pwyw" ? customAmount : ""}|${bumpSelected ? "b1" : "b0"}`;

  // Invalidate active embedded session if the buyer changes price/seats/coupon/currency/bump
  useEffect(() => {
    if (embeddedWhop && embeddedWhop.fingerprint !== checkoutFingerprint) {
      setEmbeddedWhop(null);
    }
    if (
      embeddedRecurrente &&
      embeddedRecurrente.fingerprint !== checkoutFingerprint
    ) {
      setEmbeddedRecurrente(null);
    }
    if (manualOrder && manualOrder.fingerprint !== checkoutFingerprint) {
      setManualOrder(null);
      setProofSubmitted(false);
    }
  }, [checkoutFingerprint, embeddedWhop, embeddedRecurrente, manualOrder]);

  const rawUnitCents =
    props.product.pricingModel === "pwyw"
      ? Math.round(Number(customAmount || 0) * 100)
      : (selectedVariant?.priceCents ?? props.product.basePriceCents);
  const activeUnitCents =
    props.product.pricingModel === "pwyw"
      ? rawUnitCents
      : convertAmountCents(
          rawUnitCents,
          sourceCurrency,
          selectedCurrency,
          props.storeBaseCurrency,
          props.currencyRates,
        );
  const rawExtraSeatUnitCents =
    props.product.billingInterval !== "year" && activeBillingInterval === "year"
      ? props.product.extraSeatPriceCents * 10
      : props.product.extraSeatPriceCents;
  const activeExtraSeatUnitCents = convertAmountCents(
    rawExtraSeatUnitCents,
    props.product.currency,
    selectedCurrency,
    props.storeBaseCurrency,
    props.currencyRates,
  );
  const extraSeatsTotalCents = props.product.allowExtraSeats
    ? extraSeats * activeExtraSeatUnitCents
    : 0;
  const mainShippingCents =
    isPhysical && (props.product.shippingCents ?? 0) > 0
      ? convertAmountCents(
          props.product.shippingCents ?? 0,
          props.product.currency,
          selectedCurrency,
          props.storeBaseCurrency,
          props.currencyRates,
        )
      : 0;
  const bumpShippingCents =
    isBumpPhysical && (effectiveOrderBump?.shippingCents ?? 0) > 0
      ? convertAmountCents(
          effectiveOrderBump!.shippingCents,
          effectiveOrderBump!.currency,
          selectedCurrency,
          props.storeBaseCurrency,
          props.currencyRates,
        )
      : 0;
  const rawCombinedShippingCents = Math.max(mainShippingCents, bumpShippingCents);
  const convertedFreeShipThreshold =
    requiresShipping &&
    props.storeFreeShippingThresholdCents &&
    props.storeFreeShippingThresholdCents > 0
      ? convertAmountCents(
          props.storeFreeShippingThresholdCents,
          props.storeBaseCurrency,
          selectedCurrency,
          props.storeBaseCurrency,
          props.currencyRates,
        )
      : 0;
  const fallbackSubtotal =
    activeUnitCents * (isPhysical ? quantity : 1) + extraSeatsTotalCents;
  const freeShippingUnlocked = Boolean(
    requiresShipping &&
      convertedFreeShipThreshold > 0 &&
      fallbackSubtotal + activeOrderBumpCents >= convertedFreeShipThreshold,
  );
  const activeShippingCents = freeShippingUnlocked ? 0 : rawCombinedShippingCents;
  const activeCompareAtCents =
    !selectedVariant &&
    props.product.pricingModel !== "pwyw" &&
    props.product.compareAtPriceCents &&
    props.product.compareAtPriceCents > props.product.basePriceCents
      ? convertAmountCents(
          props.product.compareAtPriceCents,
          props.product.currency,
          selectedCurrency,
          props.storeBaseCurrency,
          props.currencyRates,
        )
      : 0;
  const subtotalCents = preview ? preview.subtotalCents : fallbackSubtotal;
  const discountCents = preview ? preview.discountCents : 0;
  const totalCents =
    (preview ? preview.totalCents : fallbackSubtotal) +
    activeOrderBumpCents +
    activeShippingCents;
  const baseSeats = props.product.baseSeatLimit;
  const maxExtraCap =
    props.product.maxExtraSeats !== null && props.product.maxExtraSeats >= 0
      ? props.product.maxExtraSeats
      : 100;
  const totalSeatsIncluded =
    baseSeats !== null ? baseSeats + (props.product.allowExtraSeats ? extraSeats : 0) : null;

  function updateExtraSeats(delta: number) {
    const next = Math.max(0, Math.min(maxExtraCap, extraSeats + delta));
    setExtraSeats(next);
    if (appliedCoupon) {
      void refreshPreview(appliedCoupon, variantId, next);
    }
  }

  const billingSuffix =
    props.product.pricingModel === "subscription" && activeBillingInterval
      ? activeBillingInterval === "year"
        ? isEs ? "/año" : "/yr"
        : isEs ? "/mes" : "/mo"
      : "";

  async function refreshPreview(
    nextCoupon?: string,
    nextVariantId?: string,
    nextSeats?: number,
    nextCurrency?: string,
  ) {
    const code = (nextCoupon ?? appliedCoupon ?? "").trim();
    if (!code) {
      setPreview(null);
      setAppliedCoupon(null);
      setCouponError("");
      return;
    }
    setCouponLoading(true);
    setCouponError("");
    try {
      const res = await fetch("/api/checkout/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: props.storeId,
          productId: props.product.id,
          variantId: (nextVariantId ?? variantId) || undefined,
          couponCode: code,
          extraSeats: nextSeats ?? extraSeats,
          currency: nextCurrency ?? selectedCurrency,
          includeOrderBump: bumpSelected,
          customAmountCents:
            props.product.pricingModel === "pwyw"
              ? Math.round(Number(customAmount || 0) * 100)
              : undefined,
        }),
      });
      const raw = await res.text();
      let data: { error?: string; pricing?: PreviewPricing; couponCode?: string };
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Error calculando cupón (HTTP ${res.status}).`);
      }
      if (!res.ok || !data.pricing) {
        throw new Error(data.error || "Código de descuento inválido.");
      }
      setPreview(data.pricing);
      setAppliedCoupon(data.couponCode ?? code.toUpperCase());
    } catch (err) {
      setPreview(null);
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : "Cupón inválido.");
    } finally {
      setCouponLoading(false);
    }
  }

  function validateBuyerEmail(): boolean {
    const clean = email.trim();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError(
        isEs
          ? "Ingresa un correo electrónico válido para recibir tu compra."
          : "Enter a valid email address to receive your purchase.",
      );
      return false;
    }
    if (requiresShipping && !isShippingValid) {
      setError(
        isEs
          ? "Completa tus datos de envío (nombre, teléfono/WhatsApp, dirección y ciudad)."
          : "Please complete your shipping details (name, phone/WhatsApp, address, and city).",
      );
      return false;
    }
    return true;
  }

  async function createOrderForProvider(provider: string) {
    if (!validateBuyerEmail()) {
      throw new Error("Ingresa un correo electrónico válido.");
    }
    setError("");
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: props.storeId,
        productId: props.product.id,
        variantId: variantId || undefined,
        gatewayProvider: provider,
        customerEmail: email.trim(),
        customerName: name.trim() || shipFullName.trim() || undefined,
        couponCode: appliedCoupon || undefined,
        extraSeats,
        quantity: isPhysical ? quantity : 1,
        includeOrderBump: bumpSelected,
        shippingAddress: requiresShipping
          ? {
              fullName: shipFullName.trim(),
              phone: shipPhone.trim(),
              addressLine1: shipAddress.trim(),
              city: shipCity.trim(),
              notes: shipNotes.trim() || undefined,
            }
          : undefined,
        currency: selectedCurrency,
        customAmountCents:
          props.product.pricingModel === "pwyw"
            ? Math.round(Number(customAmount || 0) * 100)
            : undefined,
        customData: {
          ...(marketingOptIn ? { marketing_opt_in: "true" } : {}),
          ...(props.storeCollectTaxId && taxId.trim()
            ? { tax_id: taxId.trim().slice(0, 60) }
            : {}),
          ...(props.storeCollectTaxId && taxName.trim()
            ? { tax_name: taxName.trim().slice(0, 120) }
            : {}),
          ...(props.renewLicense
            ? { renew_license_id: props.renewLicense.id }
            : {}),
        },
      }),
    });

    const rawText = await res.text();
    let data: {
      error?: string;
      flow?: string;
      orderId?: string;
      orderNumber?: string;
      gatewayMode?: string;
      gatewaySessionId?: string;
      gatewayPlanId?: string;
      checkoutUrl?: string;
      formPost?: {
        actionUrl: string;
        fields: Record<string, string>;
      };
      successUrl?: string;
      instructions?: {
        referenceCode: string;
        amountCents: number;
        currency: string;
        bankAccounts: BankAccountInstruction[];
        notes?: string;
      };
    };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(
        `El servidor devolvió una respuesta inesperada (HTTP ${res.status}). Verifica los logs del contenedor o tu reverse proxy.`,
      );
    }
    if (!res.ok) {
      throw new Error(data.error || `Error en checkout (HTTP ${res.status}).`);
    }
    return data;
  }

  async function handleGatewayClick(provider: string) {
    setBusyProvider(provider);
    setError("");
    try {
      const data = await createOrderForProvider(provider);
      if (data.flow === "instant" && data.successUrl) {
        router.push(data.successUrl);
        return;
      }
      if (data.flow === "redirect" && data.checkoutUrl) {
        if (provider === "recurrente" && data.orderId) {
          setEmbeddedRecurrente({
            orderId: data.orderId,
            checkoutUrl: data.checkoutUrl,
            fingerprint: checkoutFingerprint,
          });
          return;
        }
        if (provider === "whop" && data.orderId && data.gatewaySessionId) {
          setEmbeddedWhop({
            orderId: data.orderId,
            sessionId: data.gatewaySessionId,
            planId: data.gatewayPlanId,
            checkoutUrl: data.checkoutUrl,
            mode: data.gatewayMode === "sandbox" ? "sandbox" : "live",
            fingerprint: checkoutFingerprint,
          });
          return;
        }
        if (props.embedMode && window.self !== window.top) {
          try {
            window.parent.postMessage(
              { type: "payflan:redirect", url: data.checkoutUrl },
              "*",
            );
          } catch {
            // fallback below
          }
          window.open(data.checkoutUrl, "_top");
          return;
        }
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data.flow === "form_post" && data.formPost) {
        const form = document.createElement("form");
        form.method = "POST";
        form.action = data.formPost.actionUrl;
        for (const [k, v] of Object.entries(data.formPost.fields)) {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = k;
          input.value = v;
          form.appendChild(input);
        }
        document.body.appendChild(form);
        form.submit();
        return;
      }
      if (
        data.flow === "manual_instructions" &&
        data.instructions &&
        data.orderId
      ) {
        setManualOrder({
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          ...data.instructions,
          fingerprint: checkoutFingerprint,
        });
        return;
      }
      throw new Error("Respuesta de checkout inesperada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error en el checkout.");
    } finally {
      setBusyProvider(null);
    }
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!manualOrder) return;
    setError("");
    setBusyProvider("proof");
    try {
      const res = await fetch(`/api/checkout/${manualOrder.orderId}/proof`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: proofRef }),
      });
      const raw = await res.text();
      let data: { error?: string } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        // non-json error
      }
      if (!res.ok) throw new Error(data.error || "Error enviando comprobante.");
      setProofSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusyProvider(null);
    }
  }

  const activeGateway =
    orderedGateways.find((g) => g.provider === selectedProvider) ??
    orderedGateways[0];

  const activeGatewayFixedFeeCents =
    activeGateway?.feeFixedCents && activeGateway.feeFixedCents > 0
      ? convertAmountCents(
          activeGateway.feeFixedCents,
          props.storeBaseCurrency,
          activeCurrency,
          props.storeBaseCurrency,
          props.currencyRates,
        )
      : 0;
  const gatewayFeeCents =
    totalCents > 0 && activeGateway
      ? calculateGatewayFeeCents(totalCents, {
          feePercent: activeGateway.feePercent ?? 0,
          feeFixedCents: activeGatewayFixedFeeCents,
        })
      : 0;
  const grandTotalCents = totalCents + gatewayFeeCents;
  const productWhatsAppUrl = buildWhatsAppUrl(
    props.storeWhatsAppNumber,
    buildProductWhatsAppMessage({
      storeName: props.storeName,
      productName: props.product.name,
      variantName: selectedVariant?.name,
      formattedPrice: formatMoney(activeUnitCents, activeCurrency),
      locale: props.locale ?? "es",
    }),
  );
  const manualProofWhatsAppUrl = manualOrder
    ? buildWhatsAppUrl(
        props.storeWhatsAppNumber,
        buildBankProofWhatsAppMessage({
          storeName: props.storeName,
          orderNumber: manualOrder.orderNumber || manualOrder.referenceCode,
          productName: props.product.name,
          formattedTotal: formatMoney(
            manualOrder.amountCents,
            manualOrder.currency,
          ),
          referenceCode: manualOrder.referenceCode,
          locale: props.locale ?? "es",
        }),
      )
    : null;

  const handleGatewayClickRef = useRef(handleGatewayClick);
  handleGatewayClickRef.current = handleGatewayClick;

  // Auto-load & live-refresh embedded gateways (Whop & Recurrente) whenever
  // the tab is active, email is valid, or price/seats/variant/currency changes.
  useEffect(() => {
    const provider = activeGateway?.provider;
    if (provider !== "whop" && provider !== "recurrente") return;
    if (totalCents <= 0 || isOutOfStock || !isEmailValid || !isShippingValid || busyProvider !== null) return;

    const alreadySynced =
      (provider === "whop" &&
        embeddedWhop?.fingerprint === checkoutFingerprint) ||
      (provider === "recurrente" &&
        embeddedRecurrente?.fingerprint === checkoutFingerprint);
    if (alreadySynced) return;

    const attemptKey = `${provider}|${checkoutFingerprint}|${email.trim().toLowerCase()}`;
    if (lastAutoAttemptRef.current === attemptKey) return;

    const timer = window.setTimeout(() => {
      lastAutoAttemptRef.current = attemptKey;
      void handleGatewayClickRef.current(provider);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    activeGateway?.provider,
    totalCents,
    isEmailValid,
    busyProvider,
    embeddedWhop?.fingerprint,
    embeddedRecurrente?.fingerprint,
    checkoutFingerprint,
    email,
  ]);

  function handleSelectTab(provider: string) {
    setSelectedProvider(provider);
    setError("");
    lastAutoAttemptRef.current = "";
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-12">
      {/* LEFT COLUMN — Product Showcase */}
      <section className="space-y-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-nowrap">
          <h1 className="min-w-0 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-[26px]">
            {props.product.name}
          </h1>
          <div className="flex shrink-0 items-center gap-2.5">
            {availableCurrencies.length > 1 && (
              <div className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                {availableCurrencies.map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => {
                      setSelectedCurrency(cur);
                      if (appliedCoupon) {
                        void refreshPreview(appliedCoupon, variantId, extraSeats, cur);
                      }
                    }}
                    className={`rounded-md px-2 py-0.5 transition ${
                      selectedCurrency === cur
                        ? "btn-primary text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            )}
            <div className="whitespace-nowrap text-right tabular-nums">
              {activeCompareAtCents > activeUnitCents && (
                <span className="mr-2 text-sm text-slate-400 line-through">
                  {formatMoney(activeCompareAtCents, activeCurrency)}
                </span>
              )}
              <span className="text-xl font-extrabold text-slate-950 sm:text-2xl">
                {formatMoney(activeUnitCents, activeCurrency)}
              </span>
              {billingSuffix && (
                <span className="ml-0.5 text-xs font-medium text-slate-500 sm:text-sm">
                  {billingSuffix}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Cover Image or Modern Geometric Art */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          {props.product.coverUrl ? (
            <img
              src={props.product.coverUrl}
              alt={props.product.name}
              className="aspect-[16/9] w-full object-cover"
            />
          ) : (
            <div
              className="relative flex aspect-[16/9] w-full flex-col justify-between overflow-hidden p-8 text-white"
              style={{
                background: `linear-gradient(135deg, ${props.storeColor} 0%, #18181b 100%)`,
              }}
            >
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
                  {props.storeName}
                </span>
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase backdrop-blur-xs">
                  {props.product.pricingModel === "subscription" &&
                  activeBillingInterval
                    ? activeBillingInterval === "year"
                      ? isEs ? "Suscripción anual" : "Annual subscription"
                      : isEs ? "Suscripción mensual" : "Monthly subscription"
                    : isEs ? "Pago único · Entrega inmediata" : "One-time payment · Instant delivery"}
                </span>
              </div>
              <div>
                <p className="text-2xl font-bold tracking-tight sm:text-3xl">
                  {props.product.name}
                </p>
                <p className="mt-1 text-sm text-white/75">
                  {isEs
                    ? "Checkout seguro directo con pasarelas certificadas PCI"
                    : "Direct PCI-free checkout via certified payment gateways"}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Description & What's Included */}
        <div className="space-y-4 text-sm leading-7 text-slate-600">
          {props.product.description ? (
            <p className="whitespace-pre-wrap text-base text-slate-700">
              {localizeBilingualText(props.product.description, props.locale)}
            </p>
          ) : (
            <p className="text-base text-slate-700">
              {isEs
                ? "Al completar tu compra recibirás acceso inmediato a tu producto digital en tu correo y en el portal de clientes."
                : "Upon completing your purchase you will receive instant access via email and in the Customer Portal."}
            </p>
          )}

          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {isEs ? "Qué incluye esta compra" : "What's included"}
            </p>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              {props.product.licenseEnabled && (
                <li className="flex items-center gap-2">
                  <span className="text-teal-600">✓</span>
                  {isEs ? "Llave de licencia automática " : "Instant license key "}
                  {totalSeatsIncluded !== null
                    ? isEs
                      ? `(${totalSeatsIncluded} cuentas incluidas)`
                      : `(${totalSeatsIncluded} seats included)`
                    : isEs
                      ? "(cuentas ilimitadas · activación inmediata)"
                      : "(unlimited seats · instant activation)"}
                </li>
              )}
              <li className="flex items-center gap-2">
                <span className="text-teal-600">✓</span>
                {isEs
                  ? "Acceso inmediato en el Portal de Clientes y recibo de orden"
                  : "Instant access in the Customer Portal and email receipt"}
              </li>
              <li className="flex items-center gap-2">
                <span className="text-teal-600">✓</span>
                {isEs
                  ? "Pago procesado 100% por la pasarela (tus datos de tarjeta nunca tocan este servidor)"
                  : "100% PCI-free processing (your card details never touch this server)"}
              </li>
            </ul>
          </div>

          {productWhatsAppUrl && (
            <a
              href={productWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-3 text-xs transition hover:border-emerald-300 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-950/25"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white shadow-2xs">
                  <WhatsAppIcon className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-bold text-slate-900 dark:text-zinc-100">
                    {isEs
                      ? "¿Tienes dudas antes de comprar?"
                      : "Have a question before buying?"}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                    {isEs
                      ? `Escríbele directo a ${props.storeName} por WhatsApp`
                      : `Message ${props.storeName} directly on WhatsApp`}
                  </p>
                </div>
              </div>
              <span className="shrink-0 font-bold text-emerald-700 dark:text-emerald-400">
                WhatsApp ↗
              </span>
            </a>
          )}
        </div>

        {/* Variants selector (if any) */}
        {props.variants.length > 0 && (
          <div className="space-y-2.5">
            <label className="block text-sm font-semibold text-slate-900">
              {isEs ? "Elige tu plan / variante" : "Choose your plan / variant"}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {props.variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setVariantId(v.id);
                    if (appliedCoupon) void refreshPreview(appliedCoupon, v.id);
                  }}
                  className={`rounded-xl border p-4 text-left transition ${
                    variantId === v.id
                      ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/40"
                      : "border-slate-200 bg-white hover:border-emerald-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {localizeCommonLabel(v.name, props.locale)}
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatMoney(
                        convertAmountCents(
                          v.priceCents,
                          v.currency,
                          selectedCurrency,
                          props.storeBaseCurrency,
                          props.currencyRates,
                        ),
                        selectedCurrency,
                      )}
                    </span>
                  </div>
                  {v.description && (
                    <p className="mt-1 text-xs text-slate-500">
                      {localizeCommonLabel(v.description, props.locale)}
                    </p>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Verified Buyer Reviews (only shown when real verified reviews exist) */}
        {props.reviewsSummary &&
          props.reviewsSummary.reviews.length > 0 &&
          props.reviewsSummary.stats && (
            <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {isEs ? "Reseñas verificadas" : "Verified reviews"}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {isEs
                      ? "Solo compradores con orden pagada"
                      : "Verified paid buyers only"}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-base font-extrabold text-slate-900">
                    <span className="text-amber-500">★</span>{" "}
                    {props.reviewsSummary.stats.average.toFixed(1)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {props.reviewsSummary.stats.count}{" "}
                    {props.reviewsSummary.stats.count === 1
                      ? isEs ? "reseña" : "review"
                      : isEs ? "reseñas" : "reviews"}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {props.reviewsSummary.reviews.slice(0, 4).map((rev) => (
                  <div key={rev.id} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">
                        {rev.authorName}
                      </span>
                      <span className="text-amber-500">
                        {"★".repeat(rev.rating)}
                        <span className="text-slate-200">
                          {"★".repeat(5 - rev.rating)}
                        </span>
                      </span>
                    </div>
                    {rev.comment && (
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        {rev.comment}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] font-medium text-emerald-700">
                      ✓ {isEs ? "Compra verificada" : "Verified purchase"}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
      </section>

      {/* RIGHT COLUMN — Unified PCI-Free Payment Panel */}
      <aside className="lg:sticky lg:top-8 lg:col-span-5">
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.05)]">
          {props.renewLicense && (
            <div className="border-b border-emerald-200/80 bg-emerald-50/75 px-6 py-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                {isEs ? "↻ Renovación de licencia existente" : "↻ Renewing existing license"}
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-emerald-950 break-all dark:text-emerald-100">
                {props.renewLicense.licenseKey}
              </p>
              <p className="mt-1 text-[11px] text-emerald-800/90 dark:text-emerald-300/80">
                {isEs
                  ? "Al completar el pago se extenderá automáticamente esta misma clave sin tener que reactivarla."
                  : "Once paid, this exact license key will be extended automatically—no need to reactivate."}
              </p>
            </div>
          )}
          {/* SECTION 1 — Buyer Info & Discount Code */}
          <div className="space-y-4 p-6">
            <div>
              <label className="block text-sm font-medium text-slate-800">
                {isEs ? "Correo electrónico" : "Email address"} <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                }}
                placeholder={isEs ? "tu@correo.com" : "you@example.com"}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15"
              />
            </div>

            {!isPhysical && (
              <div>
                <label className="block text-sm font-medium text-slate-800">
                  {isEs ? "Nombre" : "Name"}{" "}
                  <span className="font-normal text-slate-400">
                    {isEs ? "(opcional)" : "(optional)"}
                  </span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isEs ? "Tu nombre" : "Your name"}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15"
                />
              </div>
            )}

            {props.storeCollectTaxId && (
              <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    {isEs
                      ? "Datos fiscales (opcional)"
                      : "Tax / Billing ID (optional)"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setTaxId("CF");
                      setTaxName(isEs ? "Consumidor Final" : "Final Consumer");
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    CF
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    placeholder={isEs ? "NIT / RFC / Tax ID" : "Tax ID / VAT"}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                  <input
                    type="text"
                    maxLength={120}
                    value={taxName}
                    onChange={(e) => setTaxName(e.target.value)}
                    placeholder={
                      isEs ? "Nombre o Razón Social" : "Legal / Company name"
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            {requiresShipping && (
              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {isEs ? "Datos de envío" : "Shipping details"}
                  </p>
                  {props.product.stockQuantity !== null &&
                    props.product.stockQuantity !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isOutOfStock
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {isOutOfStock
                          ? isEs ? "Agotado" : "Out of stock"
                          : isEs
                            ? `En stock: ${props.product.stockQuantity}`
                            : `In stock: ${props.product.stockQuantity}`}
                      </span>
                    )}
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={shipFullName}
                    onChange={(e) => setShipFullName(e.target.value)}
                    placeholder={isEs ? "Nombre completo *" : "Full name *"}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                  <input
                    type="tel"
                    required
                    value={shipPhone}
                    onChange={(e) => setShipPhone(e.target.value)}
                    placeholder={isEs ? "Teléfono / WhatsApp *" : "Phone / WhatsApp *"}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={shipAddress}
                  onChange={(e) => setShipAddress(e.target.value)}
                  placeholder={isEs ? "Dirección exacta (calle, zona, casa/apto) *" : "Street address, apt/suite *"}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={shipCity}
                    onChange={(e) => setShipCity(e.target.value)}
                    placeholder={isEs ? "Ciudad / Departamento *" : "City / State *"}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={shipNotes}
                    onChange={(e) => setShipNotes(e.target.value)}
                    placeholder={isEs ? "Referencia (opcional)" : "Delivery notes (optional)"}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            {props.product.pricingModel === "pwyw" && (
              <div>
                <label className="block text-sm font-medium text-slate-800">
                  {isEs ? "Monto a pagar" : "Amount to pay"} ({activeCurrency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={(props.product.minPriceCents / 100).toFixed(2)}
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 accent-amber-500"
              />
              <span>
                {isEs
                  ? `Enviarme actualizaciones del producto y novedades de ${props.storeName}.`
                  : `Send me product updates and news from ${props.storeName}.`}
              </span>
            </label>

            {/* Collapsible Discount Code */}
            <div>
              {!showCouponInput && !appliedCoupon ? (
                <button
                  type="button"
                  onClick={() => setShowCouponInput(true)}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-800 hover:underline"
                >
                  {isEs ? "Agregar código de descuento" : "Add discount code"}
                </button>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) =>
                        setCouponInput(e.target.value.toUpperCase())
                      }
                      placeholder={isEs ? "CODIGO20" : "CODE20"}
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs uppercase"
                    />
                    <button
                      type="button"
                      disabled={couponLoading || !couponInput.trim()}
                      onClick={() => void refreshPreview(couponInput)}
                      className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {couponLoading ? "..." : isEs ? "Aplicar" : "Apply"}
                    </button>
                  </div>
                  {appliedCoupon && (
                    <div className="flex items-center justify-between text-xs text-emerald-700">
                      <span>
                        {isEs
                          ? `Cupón ${appliedCoupon} aplicado`
                          : `Coupon ${appliedCoupon} applied`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCouponInput("");
                          setAppliedCoupon(null);
                          setPreview(null);
                        }}
                        className="underline"
                      >
                        {isEs ? "Quitar" : "Remove"}
                      </button>
                    </div>
                  )}
                  {couponError && (
                    <p className="text-xs text-red-600">{couponError}</p>
                  )}
                </div>
              )}
            </div>

            {/* 1-Click Order Bump Offer */}
            {effectiveOrderBump && bumpPrices && (
              <label
                className={`block cursor-pointer rounded-2xl border-2 border-dashed p-3.5 transition ${
                  bumpSelected
                    ? "border-emerald-500 bg-emerald-50/60 dark:border-emerald-400/80 dark:bg-emerald-950/30"
                    : "border-amber-400/90 bg-amber-50/50 hover:border-amber-500 dark:border-amber-500/60 dark:bg-amber-950/20"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={includeOrderBump}
                    onChange={(e) => setIncludeOrderBump(e.target.checked)}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-amber-400 accent-emerald-600"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        ⚡ {isEs ? "Oferta especial · 1 clic" : "One-time offer · 1 click"}
                      </span>
                      {bumpPrices.savingsPercent > 0 && (
                        <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          -{bumpPrices.savingsPercent}% OFF
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-start gap-2.5">
                      {effectiveOrderBump.coverUrl && (
                        <img
                          src={effectiveOrderBump.coverUrl}
                          alt={effectiveOrderBump.name}
                          className="h-11 w-11 shrink-0 rounded-lg border border-slate-200/80 object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold leading-snug text-slate-900 dark:text-zinc-100">
                          {effectiveOrderBump.headline ||
                            (isEs
                              ? `Sí, agregar "${effectiveOrderBump.name}"`
                              : `Yes, add "${effectiveOrderBump.name}"`)}
                        </p>
                        {effectiveOrderBump.description && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-slate-600 dark:text-zinc-400">
                            {localizeBilingualText(
                              effectiveOrderBump.description,
                              props.locale ?? "en",
                            )}
                          </p>
                        )}
                        <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
                          <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                            +{formatMoney(bumpPrices.priceCents, activeCurrency)}
                          </span>
                          {bumpPrices.originalPriceCents > bumpPrices.priceCents && (
                            <span className="text-[11px] text-slate-400 line-through">
                              {formatMoney(
                                bumpPrices.originalPriceCents,
                                activeCurrency,
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </label>
            )}
          </div>

          {/* SECTION 2 — Order Summary */}
          <div className="space-y-3 border-t border-slate-200/80 px-6 py-5 text-sm">
            <p className="font-semibold text-slate-900">
              {isEs ? "Resumen de orden" : "Order summary"}
            </p>
            <div className="flex items-center justify-between gap-2 text-slate-600">
              <span className="truncate">
                {selectedVariant
                  ? `${props.product.name} (${localizeCommonLabel(selectedVariant.name, props.locale)})`
                  : props.product.name}
                {baseSeats !== null && (
                  <span className="ml-1.5 text-xs text-slate-400">
                    ({baseSeats} base)
                  </span>
                )}
              </span>
              <span className="shrink-0 font-medium tabular-nums text-slate-900">
                {formatMoney(
                  activeUnitCents * (isPhysical ? quantity : 1),
                  activeCurrency,
                )}
              </span>
            </div>

            {isPhysical && (
              <>
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span>{isEs ? "Cantidad" : "Quantity"}</span>
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={isEs ? "Restar cantidad" : "Decrease quantity"}
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-sm font-bold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 disabled:opacity-40"
                    >
                      −
                    </button>
                    <span className="min-w-5 text-center font-semibold tabular-nums text-slate-900">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={isEs ? "Sumar cantidad" : "Increase quantity"}
                      disabled={quantity >= maxPhysicalQty}
                      onClick={() =>
                        setQuantity((q) => Math.min(maxPhysicalQty, q + 1))
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-sm font-bold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>{isEs ? "Envío" : "Shipping"}</span>
                  <span className="font-medium tabular-nums text-slate-900">
                    {activeShippingCents > 0
                      ? formatMoney(activeShippingCents, activeCurrency)
                      : isEs ? "Gratis" : "Free"}
                  </span>
                </div>
              </>
            )}

            {props.product.allowExtraSeats && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span className="truncate">
                    {localizeCommonLabel(
                      props.product.extraSeatLabel || (isEs ? "Cuentas extra" : "Extra seats"),
                      props.locale,
                    )}
                  </span>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={isEs ? "Restar cuenta extra" : "Remove extra seat"}
                        disabled={extraSeats <= 0}
                        onClick={() => updateExtraSeats(-1)}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-sm font-bold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="min-w-4 text-center font-semibold tabular-nums text-slate-900">
                        {extraSeats}
                      </span>
                      <button
                        type="button"
                        aria-label={isEs ? "Agregar cuenta extra" : "Add extra seat"}
                        disabled={extraSeats >= maxExtraCap}
                        onClick={() => updateExtraSeats(1)}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-sm font-bold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                    <span className="min-w-[60px] text-right font-medium tabular-nums text-slate-900">
                      {formatMoney(extraSeatsTotalCents, activeCurrency)}
                    </span>
                  </div>
                </div>
                {totalSeatsIncluded !== null && (
                  <p className="text-[11px] text-slate-400">
                    {formatMoney(activeExtraSeatUnitCents, activeCurrency)}{" "}
                    {isEs ? "c/u · Total:" : "ea · Total:"}{" "}
                    {totalSeatsIncluded}
                    {props.product.maxExtraSeats !== null && baseSeats !== null
                      ? ` / ${baseSeats + props.product.maxExtraSeats}`
                      : ""}{" "}
                    {isEs ? "cuentas" : "seats"}
                  </p>
                )}
              </div>
            )}

            {discountCents > 0 && (
              <div className="flex items-center justify-between text-emerald-700">
                <span>{isEs ? "Descuento" : "Discount"} ({appliedCoupon})</span>
                <span className="tabular-nums">
                  -{formatMoney(discountCents, activeCurrency)}
                </span>
              </div>
            )}

            {bumpSelected && effectiveOrderBump && (
              <div className="flex items-center justify-between gap-2 text-emerald-800 dark:text-emerald-300">
                <span className="truncate">
                  ⚡ {effectiveOrderBump.name}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  +{formatMoney(activeOrderBumpCents, activeCurrency)}
                </span>
              </div>
            )}

            {!isPhysical && isBumpPhysical && (
              <div className="flex items-center justify-between text-slate-600">
                <span>{isEs ? "Envío" : "Shipping"}</span>
                <span className="font-medium tabular-nums text-slate-900">
                  {activeShippingCents > 0
                    ? formatMoney(activeShippingCents, activeCurrency)
                    : isEs ? "Gratis" : "Free"}
                </span>
              </div>
            )}

            {gatewayFeeCents > 0 && activeGateway && (
              <div className="flex items-center justify-between text-slate-500">
                <span>
                  {isEs ? "Comisión" : "Processing fee"}{" "}
                  {getGatewayShortName(activeGateway.provider, activeGateway.displayName)}
                </span>
                <span className="tabular-nums text-slate-700 dark:text-zinc-300">
                  {formatMoney(gatewayFeeCents, activeCurrency)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 text-base font-bold text-slate-950">
              <span>Total</span>
              <span className="tabular-nums">
                {formatMoney(grandTotalCents, activeCurrency)}
                {billingSuffix && (
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    {billingSuffix}
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* SECTION 3 — Uniform Gateway Selector Tabs + Inline Active Gateway */}
          <div className="space-y-4 border-t border-slate-200/80 px-6 py-5">
            {error && (
              <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {isOutOfStock ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center text-xs font-semibold text-red-700">
                {isEs
                  ? "Este producto se encuentra temporalmente agotado."
                  : "This product is temporarily out of stock."}
              </div>
            ) : totalCents === 0 ? (
              <button
                type="button"
                disabled={busyProvider !== null}
                onClick={() => void handleGatewayClick("free")}
                className="w-full rounded-xl btn-primary py-3 text-sm font-semibold text-white transition disabled:opacity-60"
              >
                {busyProvider === "free"
                  ? isEs ? "Procesando..." : "Processing..."
                  : isEs ? "Completar gratis ahora" : "Complete for free now"}
              </button>
            ) : orderedGateways.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-5 text-slate-600">
                {isEs
                  ? "Este comercio aún no ha conectado un método de pago. Un código de descuento del 100% aún puede completar la orden gratis."
                  : "This merchant hasn't connected a payment gateway yet. A 100% discount code can still complete the order for free."}
              </div>
            ) : (
              <>
                {/* Uniform Gateway Selector Buttons */}
                <div
                  className={`grid gap-2.5 ${
                    orderedGateways.length === 1 ? "grid-cols-1" : "grid-cols-2"
                  }`}
                >
                  {orderedGateways.map((gw) => {
                    const isSelected = activeGateway?.provider === gw.provider;
                    const shortName = getGatewayShortName(
                      gw.provider,
                      gw.displayName,
                    );
                    return (
                      <button
                        key={gw.provider}
                        type="button"
                        onClick={() => handleSelectTab(gw.provider)}
                        aria-pressed={isSelected}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                          isSelected
                            ? "border-amber-400 bg-amber-50/40 text-slate-950 ring-2 ring-amber-400/25 shadow-2xs dark:border-amber-400/80 dark:bg-amber-500/15 dark:text-zinc-100"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/70 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-zinc-800"
                        }`}
                      >
                        <GatewayBrandIcon provider={gw.provider} />
                        <span className="truncate">{shortName}</span>
                        {gw.mode === "sandbox" && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700">
                            Test · Admin
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Inline Active Gateway Panel */}
                {activeGateway && (
                  <div className="pt-1">
                    {activeGateway.provider === "whop" ? (
                      embeddedWhop ? (
                        <WhopEmbeddedCheckout
                          inline
                          orderId={embeddedWhop.orderId}
                          sessionId={embeddedWhop.sessionId}
                          planId={embeddedWhop.planId}
                          checkoutUrl={embeddedWhop.checkoutUrl}
                          mode={embeddedWhop.mode}
                          storeName={props.storeName}
                          locale={props.locale}
                          customerEmail={email.trim() || undefined}
                          onSuccess={(redirectUrl) => router.push(redirectUrl)}
                          onCancel={() => setEmbeddedWhop(null)}
                        />
                      ) : !isEmailValid ? (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center text-xs text-slate-500 dark:border-white/15 dark:bg-zinc-900/50 dark:text-zinc-400">
                          {isEs ? (
                            <>Ingresa tu correo electrónico arriba para cargar el formulario seguro de <strong>Whop</strong>.</>
                          ) : (
                            <>Enter your email address above to load the secure <strong>Whop</strong> checkout.</>
                          )}
                        </div>
                      ) : error ? (
                        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 dark:border-white/15 dark:bg-zinc-900/50 dark:text-zinc-300">
                          <span>{isEs ? "No se pudo cargar Whop." : "Could not load Whop."}</span>
                          <button
                            type="button"
                            onClick={() => {
                              lastAutoAttemptRef.current = "";
                              setError("");
                              void handleGatewayClick("whop");
                            }}
                            className="font-semibold text-amber-700 hover:underline dark:text-amber-400"
                          >
                            {isEs ? "↻ Reintentar" : "↻ Retry"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-xs text-slate-500">
                          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-amber-500" />
                          <span>
                            {isEs
                              ? `Cargando formulario seguro de Whop (${formatMoney(grandTotalCents, activeCurrency)})...`
                              : `Loading secure Whop checkout (${formatMoney(grandTotalCents, activeCurrency)})...`}
                          </span>
                        </div>
                      )
                    ) : activeGateway.provider === "paypal" ? (
                      !PAYPAL_SUPPORTED_CURRENCIES.has(activeCurrency) ? (
                        availableCurrencies.includes("USD") ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCurrency("USD");
                              if (appliedCoupon) {
                                void refreshPreview(
                                  appliedCoupon,
                                  variantId,
                                  extraSeats,
                                  "USD",
                                );
                              }
                            }}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFC439] px-4 py-3 text-sm font-bold text-[#003087] shadow-xs transition hover:bg-[#f5ba2e]"
                          >
                            <span>{isEs ? "Pagar con PayPal" : "Pay with PayPal"}</span>
                            <span className="rounded bg-[#003087]/10 px-1.5 py-0.5 text-[11px] font-semibold">
                              {isEs ? "Cambiar a USD" : "Switch to USD"}
                            </span>
                          </button>
                        ) : (
                          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center text-xs text-slate-500">
                            {isEs ? (
                              <>PayPal requiere cobrar en USD/EUR/MXN (activa USD en <strong>Monedas aceptadas</strong> de tu tienda).</>
                            ) : (
                              <>PayPal requires USD/EUR/MXN (enable USD under your store&apos;s <strong>Accepted currencies</strong>).</>
                            )}
                          </p>
                        )
                      ) : props.paypalClientId ? (
                        <PayPalSmartButton
                          key={activeCurrency}
                          clientId={props.paypalClientId}
                          currency={activeCurrency}
                          disabled={busyProvider !== null}
                          busy={busyProvider === "paypal"}
                          isSandbox={activeGateway.mode === "sandbox"}
                          onBeforeOpen={() => validateBuyerEmail()}
                          onCreateOrder={async () => {
                            const created = await createOrderForProvider("paypal");
                            if (!created.orderId || !created.gatewaySessionId) {
                              throw new Error(
                                isEs
                                  ? "No se pudo iniciar la orden PayPal."
                                  : "Could not start PayPal order.",
                              );
                            }
                            return {
                              orderId: created.orderId,
                              paypalOrderId: created.gatewaySessionId,
                            };
                          }}
                          onCaptured={(url) => router.push(url)}
                          onError={(msg) => setError(msg)}
                          onFallbackClick={() => void handleGatewayClick("paypal")}
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={busyProvider !== null}
                          onClick={() => void handleGatewayClick("paypal")}
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFC439] py-3 text-sm font-bold text-[#003087] hover:bg-[#f5ba2e] disabled:opacity-60"
                        >
                          {busyProvider === "paypal"
                            ? isEs ? "Abriendo PayPal..." : "Opening PayPal..."
                            : isEs
                              ? `Pagar con PayPal · ${formatMoney(grandTotalCents, activeCurrency)}`
                              : `Pay with PayPal · ${formatMoney(grandTotalCents, activeCurrency)}`}
                        </button>
                      )
                    ) : activeGateway.provider === "recurrente" ? (
                      embeddedRecurrente ? (
                        <RecurrenteEmbeddedCheckout
                          inline
                          orderId={embeddedRecurrente.orderId}
                          checkoutUrl={embeddedRecurrente.checkoutUrl}
                          storeName={props.storeName}
                          onSuccess={(redirectUrl) => router.push(redirectUrl)}
                          onCancel={() => setEmbeddedRecurrente(null)}
                        />
                      ) : !isEmailValid ? (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center text-xs text-slate-500 dark:border-white/15 dark:bg-zinc-900/50 dark:text-zinc-400">
                          {isEs ? (
                            <>Ingresa tu correo electrónico arriba para cargar el formulario seguro de <strong>Recurrente</strong>.</>
                          ) : (
                            <>Enter your email address above to load the secure <strong>Recurrente</strong> checkout.</>
                          )}
                        </div>
                      ) : error ? (
                        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 dark:border-white/15 dark:bg-zinc-900/50 dark:text-zinc-300">
                          <span>
                            {isEs
                              ? "No se pudo cargar Recurrente."
                              : "Could not load Recurrente."}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              lastAutoAttemptRef.current = "";
                              setError("");
                              void handleGatewayClick("recurrente");
                            }}
                            className="font-semibold text-amber-700 hover:underline dark:text-amber-400"
                          >
                            {isEs ? "↻ Reintentar" : "↻ Retry"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-xs text-slate-500">
                          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-500" />
                          <span>
                            {isEs
                              ? `Cargando formulario seguro de Recurrente (${formatMoney(grandTotalCents, activeCurrency)})...`
                              : `Loading secure Recurrente checkout (${formatMoney(grandTotalCents, activeCurrency)})...`}
                          </span>
                        </div>
                      )
                    ) : activeGateway.provider === "manual_bank_gt" ? (
                      manualOrder ? (
                        <div className="space-y-4">
                          <div className="rounded-xl bg-teal-50 p-4">
                            <p className="text-xs font-semibold uppercase text-teal-800">
                              {isEs
                                ? "Transferencia / Depósito Bancario"
                                : "Bank Transfer / Deposit"}
                            </p>
                            <p className="mt-1 text-xl font-extrabold text-teal-950">
                              {formatMoney(manualOrder.amountCents, manualOrder.currency)}
                            </p>
                            <p className="mt-1 text-xs text-teal-900">
                              {isEs ? "Referencia obligatoria:" : "Required reference:"}{" "}
                              <strong className="font-mono">
                                {manualOrder.referenceCode}
                              </strong>
                            </p>
                          </div>

                          <div className="space-y-2.5">
                            {manualOrder.bankAccounts.map((acc, idx) => (
                              <div
                                key={`${acc.bankName}-${idx}`}
                                className="rounded-xl border border-slate-200 p-3.5 text-xs"
                              >
                                <p className="font-bold text-slate-900">
                                  {acc.bankName} ({acc.currency})
                                </p>
                                <p className="text-slate-600">
                                  {acc.accountType}:{" "}
                                  <strong className="font-mono">
                                    {acc.accountNumber}
                                  </strong>
                                </p>
                                <p className="text-slate-600">
                                  {isEs ? "Titular:" : "Account holder:"}{" "}
                                  {acc.accountHolder}
                                </p>
                              </div>
                            ))}
                          </div>

                          {manualOrder.notes && (
                            <p className="text-xs text-slate-500">
                              {manualOrder.notes}
                            </p>
                          )}

                          {proofSubmitted ? (
                            <div className="space-y-2.5">
                              <div className="rounded-xl bg-emerald-50 p-3.5 text-xs text-emerald-800">
                                {isEs
                                  ? "¡Comprobante registrado! En cuanto el comercio valide tu depósito recibirás tu entrega."
                                  : "Receipt submitted! You will receive your delivery as soon as the merchant verifies your transfer."}{" "}
                                <button
                                  type="button"
                                  onClick={() =>
                                    router.push(`/order/${manualOrder.orderId}`)
                                  }
                                  className="font-semibold underline"
                                >
                                  {isEs ? "Ver estado de mi orden" : "View my order status"}
                                </button>
                              </div>
                              {manualProofWhatsAppUrl && (
                                <a
                                  href={manualProofWhatsAppUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] py-2.5 text-xs font-bold text-white transition hover:bg-[#1fb858]"
                                >
                                  <WhatsAppIcon className="h-4 w-4" />
                                  {isEs
                                    ? "Enviar captura de boleta por WhatsApp"
                                    : "Send receipt screenshot on WhatsApp"}
                                </a>
                              )}
                            </div>
                          ) : (
                            <form
                              onSubmit={handleSubmitProof}
                              className="space-y-2.5 border-t border-slate-200 pt-3.5"
                            >
                              <label className="block text-xs font-medium text-slate-700">
                                {isEs
                                  ? "Número de boleta o autorización bancaria"
                                  : "Bank receipt or authorization number"}
                              </label>
                              <input
                                required
                                value={proofRef}
                                onChange={(e) => setProofRef(e.target.value)}
                                placeholder={isEs ? "Ej. BI-98451234" : "e.g. TXN-98451234"}
                                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                              />
                              <button
                                type="submit"
                                disabled={busyProvider === "proof"}
                                className="w-full rounded-xl btn-primary py-2.5 text-sm font-semibold text-white transition disabled:opacity-60"
                              >
                                {busyProvider === "proof"
                                  ? isEs ? "Enviando..." : "Submitting..."
                                  : isEs
                                    ? "Ya realicé la transferencia"
                                    : "I completed the transfer"}
                              </button>
                              {manualProofWhatsAppUrl && (
                                <a
                                  href={manualProofWhatsAppUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50/70 py-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100/80"
                                >
                                  <WhatsAppIcon className="h-4 w-4 text-[#25D366]" />
                                  {isEs
                                    ? "También puedo enviar mi boleta por WhatsApp"
                                    : "Or send my transfer receipt on WhatsApp"}
                                </a>
                              )}
                            </form>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <p className="text-xs text-slate-500">
                            {getGatewayHelperText("manual_bank_gt", props.locale ?? "en")}
                          </p>
                          <button
                            type="button"
                            disabled={busyProvider !== null}
                            onClick={() =>
                              void handleGatewayClick("manual_bank_gt")
                            }
                            className="flex w-full items-center justify-center gap-2 rounded-xl btn-primary px-4 py-3 text-sm font-semibold text-white transition disabled:opacity-60"
                          >
                            <GatewayBrandIcon provider="manual_bank_gt" />
                            <span>
                              {busyProvider === "manual_bank_gt"
                                ? isEs
                                  ? "Generando referencia..."
                                  : "Generating reference..."
                                : isEs
                                  ? `Ver cuentas bancarias · ${formatMoney(grandTotalCents, activeCurrency)}`
                                  : `View bank accounts · ${formatMoney(grandTotalCents, activeCurrency)}`}
                            </span>
                          </button>
                        </div>
                      )
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs text-slate-500">
                          {getGatewayHelperText(activeGateway.provider, props.locale ?? "en")}
                        </p>
                        <button
                          type="button"
                          disabled={busyProvider !== null}
                          onClick={() =>
                            void handleGatewayClick(activeGateway.provider)
                          }
                          className="flex w-full items-center justify-center gap-2 rounded-xl btn-primary px-4 py-3 text-sm font-semibold text-white transition disabled:opacity-60"
                        >
                          <GatewayBrandIcon provider={activeGateway.provider} />
                          <span>
                            {busyProvider === activeGateway.provider
                              ? isEs
                                ? "Conectando con pasarela..."
                                : "Connecting to gateway..."
                              : isEs
                                ? `Pagar ${formatMoney(grandTotalCents, activeCurrency)} con ${getGatewayShortName(activeGateway.provider, activeGateway.displayName)} →`
                                : `Pay ${formatMoney(grandTotalCents, activeCurrency)} with ${getGatewayShortName(activeGateway.provider, activeGateway.displayName)} →`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="space-y-1.5 pt-2 text-center text-[11px] leading-4 text-slate-400">
              {props.storeName.trim().toLowerCase() === "payflan" ? (
                <p>
                  {isEs ? (
                    <>
                      Al completar tu compra aceptas los{" "}
                      <a
                        href="https://payflan.com/terminos.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-slate-600"
                      >
                        Términos
                      </a>
                      ,{" "}
                      <a
                        href="https://payflan.com/privacidad.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-slate-600"
                      >
                        Privacidad
                      </a>{" "}
                      y la{" "}
                      <a
                        href="https://payflan.com/reembolsos.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-slate-600"
                      >
                        Política de no reembolsos
                      </a>{" "}
                      (entrega digital inmediata).
                    </>
                  ) : (
                    <>
                      By completing this purchase, you agree to the{" "}
                      <a
                        href="https://payflan.com/terminos.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-slate-600"
                      >
                        Terms
                      </a>
                      ,{" "}
                      <a
                        href="https://payflan.com/privacidad.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-slate-600"
                      >
                        Privacy Policy
                      </a>
                      , and{" "}
                      <a
                        href="https://payflan.com/reembolsos.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-slate-600"
                      >
                        Final Sale / No-Refund Policy
                      </a>{" "}
                      (immediate digital delivery).
                    </>
                  )}
                </p>
              ) : (
                <p>
                  {isEs
                    ? `Al completar tu compra aceptas las condiciones de venta de ${props.storeName} y la entrega digital inmediata cuando aplique.`
                    : `By completing this purchase, you agree to ${props.storeName}'s terms of sale and consent to immediate digital delivery where applicable.`}
                </p>
              )}
              <p>
                {isEs
                  ? `Ningún dato de tarjeta se almacena ni procesa en ${props.storeName}.`
                  : `No card details are ever stored or processed on ${props.storeName}.`}
              </p>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
