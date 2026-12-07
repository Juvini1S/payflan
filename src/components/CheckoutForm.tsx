"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BankAccountInstruction } from "@/gateways/types";
import { formatMoney } from "@/lib/pricing";

export function CheckoutForm(props: {
  storeId: string;
  product: {
    id: string;
    name: string;
    pricingModel: "one_time" | "subscription" | "pwyw";
    basePriceCents: number;
    minPriceCents: number;
    currency: string;
    allowExtraSeats: boolean;
    extraSeatPriceCents: number;
    extraSeatLabel: string;
  };
  variants: Array<{ id: string; name: string; priceCents: number; currency: string }>;
  gateways: Array<{ provider: string; displayName: string; mode: string }>;
  prefillEmail: string;
  preselectedVariantId: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState(props.prefillEmail);
  const [name, setName] = useState("");
  const [variantId, setVariantId] = useState(props.preselectedVariantId);
  const [gatewayProvider, setGatewayProvider] = useState(
    props.gateways[0]?.provider ?? "",
  );
  const [couponCode, setCouponCode] = useState("");
  const [extraSeats, setExtraSeats] = useState(0);
  const [customAmount, setCustomAmount] = useState(
    (props.product.basePriceCents / 100).toFixed(2),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Manual Guatemala bank transfer state
  const [manualOrder, setManualOrder] = useState<{
    orderId: string;
    referenceCode: string;
    amountCents: number;
    currency: string;
    bankAccounts: BankAccountInstruction[];
    notes?: string;
  } | null>(null);
  const [proofRef, setProofRef] = useState("");
  const [proofSubmitted, setProofSubmitted] = useState(false);

  const selectedVariant = props.variants.find((v) => v.id === variantId);
  const activeCurrency = selectedVariant?.currency ?? props.product.currency;
  const activeUnitCents =
    props.product.pricingModel === "pwyw"
      ? Math.round(Number(customAmount || 0) * 100)
      : (selectedVariant?.priceCents ?? props.product.basePriceCents);
  const estimatedTotalCents =
    activeUnitCents +
    (props.product.allowExtraSeats
      ? extraSeats * props.product.extraSeatPriceCents
      : 0);

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: props.storeId,
          productId: props.product.id,
          variantId: variantId || undefined,
          gatewayProvider: gatewayProvider || "free",
          customerEmail: email,
          customerName: name || undefined,
          couponCode: couponCode || undefined,
          extraSeats,
          customAmountCents:
            props.product.pricingModel === "pwyw"
              ? Math.round(Number(customAmount || 0) * 100)
              : undefined,
        }),
      });
      const rawText = await res.text();
      let data: {
        error?: string;
        flow?: string;
        orderId?: string;
        checkoutUrl?: string;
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

      if (data.flow === "instant" && data.successUrl) {
        router.push(data.successUrl);
        return;
      }
      if (data.flow === "redirect" && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data.flow === "manual_instructions" && data.instructions && data.orderId) {
        setManualOrder({
          orderId: data.orderId,
          ...data.instructions,
        });
        return;
      }
      throw new Error("Respuesta de checkout inesperada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error en el checkout");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!manualOrder) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/checkout/${manualOrder.orderId}/proof`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: proofRef }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Error enviando comprobante.");
      setProofSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  if (manualOrder) {
    return (
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="rounded-xl bg-teal-50 p-4">
          <p className="text-xs font-semibold uppercase text-teal-800">
            Transferencia / Depósito Bancario
          </p>
          <p className="mt-1 text-2xl font-extrabold text-teal-950">
            {formatMoney(manualOrder.amountCents, manualOrder.currency)}
          </p>
          <p className="mt-1 text-sm text-teal-900">
            Referencia obligatoria:{" "}
            <strong className="font-mono">{manualOrder.referenceCode}</strong>
          </p>
        </div>

        <div className="space-y-3">
          {manualOrder.bankAccounts.map((acc, idx) => (
            <div
              key={`${acc.bankName}-${idx}`}
              className="rounded-xl border border-slate-200 p-4 text-sm"
            >
              <p className="font-bold text-slate-900">
                {acc.bankName} ({acc.currency})
              </p>
              <p className="text-slate-600">
                {acc.accountType}: <strong className="font-mono">{acc.accountNumber}</strong>
              </p>
              <p className="text-slate-600">Titular: {acc.accountHolder}</p>
            </div>
          ))}
        </div>

        {manualOrder.notes && (
          <p className="text-xs text-slate-500">{manualOrder.notes}</p>
        )}

        {proofSubmitted ? (
          <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
            ¡Comprobante registrado! En cuanto el comercio valide tu depósito recibirás tu entrega.{" "}
            <button
              type="button"
              onClick={() => router.push(`/order/${manualOrder.orderId}`)}
              className="font-semibold underline"
            >
              Ver estado de mi orden
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmitProof} className="space-y-3 border-t border-slate-200 pt-4">
            <label className="block text-sm font-medium">
              Número de boleta o autorización bancaria
            </label>
            <input
              required
              value={proofRef}
              onChange={(e) => setProofRef(e.target.value)}
              placeholder="Ej. BI-98451234"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              {loading ? "Enviando..." : "Ya realicé la transferencia"}
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleCheckout}
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      {props.variants.length > 0 && (
        <div>
          <label className="block text-sm font-semibold text-slate-800">
            Selecciona una variante
          </label>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {props.variants.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setVariantId(v.id)}
                className={`rounded-xl border p-3 text-left text-sm ${
                  variantId === v.id
                    ? "border-teal-700 bg-teal-50/50"
                    : "border-slate-200"
                }`}
              >
                <p className="font-semibold">{v.name}</p>
                <p className="text-xs text-slate-500">
                  {formatMoney(v.priceCents, v.currency)}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {props.product.pricingModel === "pwyw" && (
        <div>
          <label className="block text-sm font-medium">
            Monto a pagar ({activeCurrency})
          </label>
          <input
            type="number"
            step="0.01"
            min={(props.product.minPriceCents / 100).toFixed(2)}
            value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium">Correo electrónico</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="cliente@correo.com"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium">Nombre</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tu nombre"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </div>
      </div>

      {props.product.allowExtraSeats && (
        <div>
          <label className="block text-sm font-medium">
            {props.product.extraSeatLabel} adicionales (
            {formatMoney(props.product.extraSeatPriceCents, activeCurrency)} c/u)
          </label>
          <input
            type="number"
            min={0}
            max={100}
            value={extraSeats}
            onChange={(e) => setExtraSeats(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1 w-32 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      )}

      <div>
        <label className="block text-sm font-medium">Cupón de descuento (opcional)</label>
        <input
          type="text"
          value={couponCode}
          onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
          placeholder="PROMO20"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono uppercase"
        />
      </div>

      {estimatedTotalCents > 0 && (
        <div>
          <label className="block text-sm font-semibold text-slate-800">
            Método de pago
          </label>
          {props.gateways.length === 0 ? (
            <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              Esta tienda aún no tiene pasarelas de pago activadas.
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {props.gateways.map((gw) => (
                <label
                  key={gw.provider}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 text-sm ${
                    gatewayProvider === gw.provider
                      ? "border-teal-700 bg-teal-50/40"
                      : "border-slate-200"
                  }`}
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    <input
                      type="radio"
                      name="gateway"
                      checked={gatewayProvider === gw.provider}
                      onChange={() => setGatewayProvider(gw.provider)}
                    />
                    {gw.displayName}
                  </span>
                  {gw.mode === "sandbox" && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      Sandbox
                    </span>
                  )}
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between border-t border-slate-200 pt-4">
        <div>
          <p className="text-xs text-slate-500">Total estimado</p>
          <p className="text-2xl font-extrabold text-slate-900">
            {formatMoney(estimatedTotalCents, activeCurrency)}
          </p>
        </div>
        <button
          type="submit"
          disabled={loading || (estimatedTotalCents > 0 && props.gateways.length === 0)}
          className="rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {loading ? "Procesando..." : "Pagar ahora"}
        </button>
      </div>
    </form>
  );
}
