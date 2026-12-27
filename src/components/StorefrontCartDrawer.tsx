"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { BankAccountInstruction } from "@/gateways/types";
import type { AppLocale } from "@/lib/i18n";
import { calculateGatewayFeeCents, formatMoney } from "@/lib/pricing";
import {
  buildBankProofWhatsAppMessage,
  buildWhatsAppUrl,
} from "@/lib/whatsapp";
import { GatewayBrandIcon, getGatewayShortName } from "./GatewayBrandIcon";
import { RecurrenteEmbeddedCheckout } from "./RecurrenteEmbeddedCheckout";
import { WhatsAppIcon } from "./WhatsAppIcon";
import { WhopEmbeddedCheckout } from "./WhopEmbeddedCheckout";

export interface CartDrawerProduct {
  id: string;
  name: string;
  coverUrl: string | null;
  deliveryType: string;
  stockQuantity?: number | null;
  shippingCents?: number;
  basePriceCents: number;
  currency: string;
}

export interface CartItemEntry {
  product: CartDrawerProduct;
  quantity: number;
}

export interface CartGatewayOption {
  provider: string;
  displayName: string;
  mode: string;
  feePercent?: number;
  feeFixedCents?: number;
}

export function StorefrontCartDrawer(props: {
  locale?: AppLocale;
  open: boolean;
  onClose: () => void;
  storeId: string;
  storeName: string;
  defaultCurrency: string;
  whatsappNumber?: string | null;
  freeShippingThresholdCents?: number | null;
  items: CartItemEntry[];
  gateways: CartGatewayOption[];
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
}) {
  const isEs = props.locale === "es";
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [city, setCity] = useState("");
  const [notes, setNotes] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponDiscountCents, setCouponDiscountCents] = useState(0);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [selectedProvider, setSelectedProvider] = useState(
    () => props.gateways[0]?.provider ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [embeddedWhop, setEmbeddedWhop] = useState<{
    orderId: string;
    sessionId: string;
    checkoutUrl: string;
    mode: "sandbox" | "live";
  } | null>(null);
  const [embeddedRecurrente, setEmbeddedRecurrente] = useState<{
    orderId: string;
    checkoutUrl: string;
  } | null>(null);
  const [manualOrder, setManualOrder] = useState<{
    orderId: string;
    orderNumber?: string;
    referenceCode: string;
    amountCents: number;
    currency: string;
    bankAccounts: BankAccountInstruction[];
    notes?: string;
  } | null>(null);

  useEffect(() => {
    if (!props.open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") props.onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props]);

  // Reset coupon discount if cart items change (user can re-apply cleanly)
  const itemsFingerprint = props.items
    .map((i) => `${i.product.id}:${i.quantity}`)
    .join("|");
  useEffect(() => {
    if (!appliedCoupon) return;
    setCouponDiscountCents(0);
    setAppliedCoupon(null);
  }, [itemsFingerprint]);

  if (!props.open) return null;

  const currency =
    props.items[0]?.product.currency || props.defaultCurrency || "GTQ";
  const hasPhysical = props.items.some(
    (i) => i.product.deliveryType === "physical",
  );
  const subtotalCents = props.items.reduce(
    (sum, i) => sum + i.product.basePriceCents * i.quantity,
    0,
  );
  const rawShippingCents = hasPhysical
    ? Math.max(
        0,
        ...props.items
          .filter((i) => i.product.deliveryType === "physical")
          .map((i) => i.product.shippingCents ?? 0),
      )
    : 0;
  const freeThreshold =
    hasPhysical &&
    props.freeShippingThresholdCents &&
    props.freeShippingThresholdCents > 0
      ? props.freeShippingThresholdCents
      : 0;
  const freeShippingUnlocked =
    freeThreshold > 0 && subtotalCents >= freeThreshold;
  const remainingForFreeShipping = Math.max(0, freeThreshold - subtotalCents);
  const freeShipProgressPct =
    freeThreshold > 0
      ? Math.min(100, Math.round((subtotalCents / freeThreshold) * 100))
      : 0;

  const shippingCents = freeShippingUnlocked ? 0 : rawShippingCents;
  const activeGateway =
    props.gateways.find((g) => g.provider === selectedProvider) ??
    props.gateways[0];
  const preFeeTotalCents =
    Math.max(0, subtotalCents - couponDiscountCents) + shippingCents;
  const gatewayFeeCents =
    preFeeTotalCents > 0 && activeGateway
      ? calculateGatewayFeeCents(preFeeTotalCents, {
          feePercent: activeGateway.feePercent ?? 0,
          feeFixedCents: activeGateway.feeFixedCents ?? 0,
        })
      : 0;
  const grandTotalCents = preFeeTotalCents + gatewayFeeCents;

  async function handleApplyCoupon() {
    const code = couponInput.trim().toUpperCase();
    if (!code || props.items.length === 0) return;
    setCouponLoading(true);
    setCouponError("");
    try {
      const res = await fetch("/api/checkout/cart/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: props.storeId,
          currency,
          couponCode: code,
          items: props.items.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
          })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        discountCents?: number;
        couponCode?: string | null;
      };
      if (!res.ok || !data.couponCode) {
        throw new Error(
          data.error ||
            (isEs ? "Cupón inválido." : "Invalid discount code."),
        );
      }
      setAppliedCoupon(data.couponCode);
      setCouponDiscountCents(data.discountCents ?? 0);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponDiscountCents(0);
      setCouponError(
        err instanceof Error
          ? err.message
          : isEs
            ? "Cupón inválido."
            : "Invalid discount code.",
      );
    } finally {
      setCouponLoading(false);
    }
  }

  async function handleCheckout() {
    setError("");
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(
        isEs
          ? "Ingresa un correo electrónico válido."
          : "Enter a valid email address.",
      );
      return;
    }
    if (
      hasPhysical &&
      (fullName.trim().length < 2 ||
        phone.trim().length < 6 ||
        addressLine1.trim().length < 4 ||
        city.trim().length < 2)
    ) {
      setError(
        isEs
          ? "Completa tus datos de envío (nombre, WhatsApp, dirección y ciudad)."
          : "Please complete your shipping details (name, phone, address, and city).",
      );
      return;
    }
    const provider = grandTotalCents === 0 ? "free" : activeGateway?.provider;
    if (!provider) {
      setError(
        isEs
          ? "Esta tienda aún no tiene pasarelas de pago configuradas."
          : "This store doesn't have a payment gateway configured yet.",
      );
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/checkout/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: props.storeId,
          gatewayProvider: provider,
          customerEmail: cleanEmail,
          customerName: fullName.trim() || undefined,
          couponCode: appliedCoupon || undefined,
          currency,
          items: props.items.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
          })),
          shippingAddress: hasPhysical
            ? {
                fullName: fullName.trim(),
                phone: phone.trim(),
                addressLine1: addressLine1.trim(),
                city: city.trim(),
                notes: notes.trim() || undefined,
              }
            : undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        flow?: string;
        orderId?: string;
        orderNumber?: string;
        gatewayMode?: string;
        gatewaySessionId?: string;
        checkoutUrl?: string;
        successUrl?: string;
        formPost?: { actionUrl: string; fields: Record<string, string> };
        instructions?: {
          referenceCode: string;
          amountCents: number;
          currency: string;
          bankAccounts: BankAccountInstruction[];
          notes?: string;
        };
      };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isEs
              ? "No se pudo iniciar el pago del carrito."
              : "Could not start cart checkout."),
        );
      }

      if (data.flow === "instant" && data.successUrl) {
        props.onClearCart();
        router.push(data.successUrl);
        return;
      }
      if (data.flow === "redirect" && data.checkoutUrl) {
        if (provider === "whop" && data.orderId && data.gatewaySessionId) {
          setEmbeddedWhop({
            orderId: data.orderId,
            sessionId: data.gatewaySessionId,
            checkoutUrl: data.checkoutUrl,
            mode: data.gatewayMode === "sandbox" ? "sandbox" : "live",
          });
          return;
        }
        if (provider === "recurrente" && data.orderId) {
          setEmbeddedRecurrente({
            orderId: data.orderId,
            checkoutUrl: data.checkoutUrl,
          });
          return;
        }
        props.onClearCart();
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
        props.onClearCart();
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
        });
        return;
      }
      throw new Error(
        isEs ? "Respuesta inesperada del servidor." : "Unexpected server response.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isEs
            ? "Error en el checkout."
            : "Checkout error.",
      );
    } finally {
      setBusy(false);
    }
  }

  const manualWhatsAppUrl = manualOrder
    ? buildWhatsAppUrl(
        props.whatsappNumber,
        buildBankProofWhatsAppMessage({
          storeName: props.storeName,
          orderNumber: manualOrder.orderNumber || manualOrder.referenceCode,
          formattedTotal: formatMoney(
            manualOrder.amountCents,
            manualOrder.currency,
          ),
          referenceCode: manualOrder.referenceCode,
          locale: props.locale ?? "en",
        }),
      )
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
      onClick={props.onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isEs ? "Tu carrito" : "Your cart"} (
              {props.items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
            <p className="text-xs text-slate-500">
              {hasPhysical
                ? isEs
                  ? `Un solo pago y un solo envío en ${props.storeName}`
                  : `Single checkout & combined shipping at ${props.storeName}`
                : isEs
                  ? `Pago único con entrega inmediata en ${props.storeName}`
                  : `Single checkout with instant delivery at ${props.storeName}`}
            </p>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            aria-label={isEs ? "Cerrar carrito" : "Close cart"}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-sm">
          {embeddedWhop ? (
            <WhopEmbeddedCheckout
              inline
              orderId={embeddedWhop.orderId}
              sessionId={embeddedWhop.sessionId}
              checkoutUrl={embeddedWhop.checkoutUrl}
              mode={embeddedWhop.mode}
              storeName={props.storeName}
              customerEmail={email.trim() || undefined}
              onSuccess={(url) => {
                props.onClearCart();
                router.push(url);
              }}
              onCancel={() => setEmbeddedWhop(null)}
            />
          ) : embeddedRecurrente ? (
            <RecurrenteEmbeddedCheckout
              inline
              orderId={embeddedRecurrente.orderId}
              checkoutUrl={embeddedRecurrente.checkoutUrl}
              storeName={props.storeName}
              onSuccess={(url) => {
                props.onClearCart();
                router.push(url);
              }}
              onCancel={() => setEmbeddedRecurrente(null)}
            />
          ) : manualOrder ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-teal-50 p-4">
                <p className="text-xs font-bold uppercase text-teal-800">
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
              {manualOrder.bankAccounts.map((acc, idx) => (
                <div
                  key={`${acc.bankName}-${idx}`}
                  className="rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <p className="font-bold text-slate-900">
                    {acc.bankName} ({acc.currency})
                  </p>
                  <p className="text-slate-600">
                    {acc.accountType}:{" "}
                    <strong className="font-mono">{acc.accountNumber}</strong>
                  </p>
                  <p className="text-slate-600">
                    {isEs ? "Titular:" : "Holder:"} {acc.accountHolder}
                  </p>
                </div>
              ))}
              {manualWhatsAppUrl && (
                <a
                  href={manualWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] py-2.5 text-xs font-bold text-white transition hover:bg-[#1fb858]"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  {isEs
                    ? "Enviar comprobante por WhatsApp"
                    : "Send transfer receipt on WhatsApp"}
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  props.onClearCart();
                  router.push(`/order/${manualOrder.orderId}`);
                }}
                className="btn-primary w-full rounded-xl py-2.5 text-xs font-semibold text-white"
              >
                {isEs ? "Ver estado de mi pedido →" : "View my order status →"}
              </button>
            </div>
          ) : props.items.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              {isEs
                ? "Tu carrito está vacío. Agrega productos desde la tienda."
                : "Your cart is empty. Add products from the store."}
            </div>
          ) : (
            <>
              {/* Free Shipping Progress Bar */}
              {freeThreshold > 0 && rawShippingCents > 0 && (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    freeShippingUnlocked
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                      : "border-slate-200 bg-slate-50/70 text-slate-700"
                  }`}
                >
                  <p className="font-semibold">
                    {freeShippingUnlocked
                      ? isEs
                        ? "✓ ¡Envío gratis desbloqueado!"
                        : "✓ Free shipping unlocked!"
                      : isEs
                        ? `Te faltan ${formatMoney(remainingForFreeShipping, currency)} para envío gratis`
                        : `Add ${formatMoney(remainingForFreeShipping, currency)} more for free shipping`}
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                      style={{ width: `${freeShipProgressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Cart Items */}
              <div className="space-y-3">
                {props.items.map(({ product, quantity }) => {
                  const maxQty =
                    product.deliveryType === "physical" &&
                    product.stockQuantity !== null &&
                    product.stockQuantity !== undefined
                      ? Math.max(1, product.stockQuantity)
                      : 50;
                  return (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {product.name}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatMoney(product.basePriceCents, product.currency)}{" "}
                          {isEs ? "c/u" : "ea"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => props.onUpdateQty(product.id, -1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-sm font-bold text-slate-700"
                        >
                          −
                        </button>
                        <span className="min-w-4 text-center text-xs font-bold tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          disabled={quantity >= maxQty}
                          onClick={() => props.onUpdateQty(product.id, 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-sm font-bold text-slate-700 disabled:opacity-40"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onRemoveItem(product.id)}
                          aria-label={isEs ? "Quitar" : "Remove"}
                          className="ml-1 text-xs text-slate-400 hover:text-red-600"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Coupon Input */}
              <div className="space-y-1.5 border-t border-slate-200 pt-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) =>
                      setCouponInput(e.target.value.toUpperCase())
                    }
                    placeholder={
                      isEs ? "Código de descuento" : "Discount code"
                    }
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs uppercase"
                  />
                  <button
                    type="button"
                    disabled={couponLoading || !couponInput.trim()}
                    onClick={() => void handleApplyCoupon()}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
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
                        setCouponDiscountCents(0);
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

              {/* Buyer & Shipping Info */}
              <div className="space-y-2.5 border-t border-slate-200 pt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  {hasPhysical
                    ? isEs
                      ? "Contacto y datos de envío"
                      : "Contact & shipping details"
                    : isEs
                      ? "Datos de contacto"
                      : "Contact details"}
                </p>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={isEs ? "Correo electrónico *" : "Email address *"}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                {hasPhysical && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={isEs ? "Nombre completo *" : "Full name *"}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={isEs ? "WhatsApp / Tel *" : "Phone / WhatsApp *"}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      required
                      value={addressLine1}
                      onChange={(e) => setAddressLine1(e.target.value)}
                      placeholder={
                        isEs
                          ? "Dirección exacta (calle, zona, casa/apto) *"
                          : "Street address, apt/suite *"
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder={isEs ? "Ciudad / Depto *" : "City / State *"}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={
                          isEs ? "Referencia (opcional)" : "Notes (optional)"
                        }
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Order Summary */}
              <div className="space-y-2 border-t border-slate-200 pt-4 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {formatMoney(subtotalCents, currency)}
                  </span>
                </div>
                {couponDiscountCents > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      {isEs ? "Descuento" : "Discount"} ({appliedCoupon})
                    </span>
                    <span className="font-semibold tabular-nums">
                      -{formatMoney(couponDiscountCents, currency)}
                    </span>
                  </div>
                )}
                {hasPhysical && (
                  <div className="flex justify-between text-slate-600">
                    <span>{isEs ? "Envío único" : "Shipping"}</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {shippingCents > 0
                        ? formatMoney(shippingCents, currency)
                        : isEs ? "Gratis" : "Free"}
                    </span>
                  </div>
                )}
                {gatewayFeeCents > 0 && activeGateway && (
                  <div className="flex justify-between text-slate-500">
                    <span>
                      {isEs ? "Comisión" : "Processing fee"}{" "}
                      {getGatewayShortName(
                        activeGateway.provider,
                        activeGateway.displayName,
                      )}
                    </span>
                    <span className="tabular-nums">
                      {formatMoney(gatewayFeeCents, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-950">
                  <span>Total</span>
                  <span className="tabular-nums">
                    {formatMoney(grandTotalCents, currency)}
                  </span>
                </div>
              </div>

              {/* Gateway Selector */}
              {props.gateways.length > 0 && grandTotalCents > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {props.gateways.map((gw) => {
                    const isSelected = activeGateway?.provider === gw.provider;
                    return (
                      <button
                        key={gw.provider}
                        type="button"
                        onClick={() => setSelectedProvider(gw.provider)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                          isSelected
                            ? "border-amber-400 bg-amber-50/40 text-slate-950 ring-2 ring-amber-400/25 dark:border-amber-400/80 dark:bg-amber-500/15 dark:text-zinc-100"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200"
                        }`}
                      >
                        <GatewayBrandIcon provider={gw.provider} />
                        <span className="truncate">
                          {getGatewayShortName(gw.provider, gw.displayName)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={busy || props.items.length === 0}
                onClick={() => void handleCheckout()}
                className="btn-primary w-full rounded-xl py-3 text-sm font-semibold text-white transition disabled:opacity-60"
              >
                {busy
                  ? isEs ? "Procesando..." : "Processing..."
                  : grandTotalCents === 0
                    ? isEs ? "Completar gratis →" : "Complete for free →"
                    : isEs
                      ? `Pagar ${formatMoney(grandTotalCents, currency)} →`
                      : `Pay ${formatMoney(grandTotalCents, currency)} →`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
