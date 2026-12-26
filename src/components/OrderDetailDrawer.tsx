"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/pricing";
import {
  buildMerchantToBuyerWhatsAppMessage,
  buildWhatsAppUrl,
} from "@/lib/whatsapp";
import { CopyLicenseButton } from "./CopyLicenseButton";
import { WhatsAppIcon } from "./WhatsAppIcon";

export interface ShippingAddressData {
  fullName?: string;
  phone?: string;
  addressLine1?: string;
  city?: string;
  notes?: string;
}

export interface DrawerOrderData {
  id: string;
  orderNumber: string;
  customerEmail: string;
  customerName?: string;
  gatewayProvider: string;
  gatewayMode?: string;
  status: string;
  totalCents: number;
  refundedCents: number;
  gatewayFeeCents?: number;
  currency: string;
  proofReference: string | null;
  proofFileKey?: string | null;
  createdAt: string;
  productName?: string;
  isRenewal?: boolean;
  quantity?: number;
  shippingCents?: number;
  shippingAddress?: ShippingAddressData | null;
  shippingStatus?: string | null;
  trackingCarrier?: string | null;
  trackingNumber?: string | null;
  license?: {
    licenseKey: string;
    status: string;
    seatLimit: number | null;
    expiresAt: string | null;
  } | null;
}

export function OrderDetailDrawer(props: {
  order: DrawerOrderData | null;
  storeName?: string;
  onClose: () => void;
  onApproveManual: (orderId: string) => void;
  onRejectManual?: (orderId: string) => void;
  onRefund: (orderId: string) => void;
  onShippingUpdated?: () => void;
}) {
  const order = props.order;
  const [shipStatus, setShipStatus] = useState<"pending" | "shipped" | "delivered">("pending");
  const [carrier, setCarrier] = useState("");
  const [tracking, setTracking] = useState("");
  const [savingShip, setSavingShip] = useState(false);
  const [shipNotice, setShipNotice] = useState("");

  useEffect(() => {
    if (!order) return;
    setShipStatus(
      order.shippingStatus === "shipped" || order.shippingStatus === "delivered"
        ? order.shippingStatus
        : "pending",
    );
    setCarrier(order.trackingCarrier || "");
    setTracking(order.trackingNumber || "");
    setShipNotice("");
  }, [order]);

  useEffect(() => {
    if (!order) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") props.onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [order, props]);

  if (!order) return null;

  const statusTone =
    order.status === "paid"
      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
      : order.status === "awaiting_verification"
        ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
        : order.status === "refunded" || order.status === "partially_refunded"
          ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
          : order.status === "rejected"
            ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
            : "bg-slate-100 text-slate-600";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[2px]"
      onClick={props.onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <p className="font-mono text-sm font-bold text-slate-900">
                {order.orderNumber}
              </p>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusTone}`}
              >
                {order.status}
              </span>
              {order.isRenewal && (
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                  Renovación
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {new Date(order.createdAt).toLocaleString("es-GT")}
            </p>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            aria-label="Cerrar detalle"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6 text-sm">
          {/* Amount & Gateway */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {order.gatewayFeeCents && order.gatewayFeeCents > 0
                ? "Ganancia neta"
                : "Total de la orden"}
            </p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-950">
              {formatMoney(
                Math.max(
                  0,
                  order.totalCents -
                    order.refundedCents -
                    (order.gatewayFeeCents ?? 0),
                ),
                order.currency,
              )}
            </p>
            {order.gatewayFeeCents && order.gatewayFeeCents > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                <span>
                  Bruto cobrado:{" "}
                  <strong>{formatMoney(order.totalCents, order.currency)}</strong>
                </span>
                <span>
                  Comisión pasarela:{" "}
                  <strong>
                    {formatMoney(order.gatewayFeeCents, order.currency)}
                  </strong>
                </span>
              </div>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>
                Pasarela:{" "}
                <strong className="capitalize">
                  {order.gatewayProvider.replace(/_/g, " ")}
                </strong>
              </span>
              {order.gatewayMode && (
                <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                  {order.gatewayMode}
                </span>
              )}
            </div>
            {order.refundedCents > 0 && (
              <p className="mt-1.5 text-xs font-medium text-amber-700">
                Reembolsado: {formatMoney(order.refundedCents, order.currency)}
              </p>
            )}
          </div>

          {/* Product & Customer */}
          <div className="space-y-3 rounded-xl border border-slate-200/80 p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Producto
              </p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {order.productName || "Producto digital"}
              </p>
            </div>
            <div className="border-t border-slate-100 pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Cliente
              </p>
              <p className="mt-0.5 font-medium text-slate-900">
                {order.customerEmail}
              </p>
              {order.customerName && (
                <p className="text-xs text-slate-500">{order.customerName}</p>
              )}
            </div>
            {(order.proofReference || order.proofFileKey) && (
              <div className="border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Comprobante bancario
                  </p>
                  {order.proofFileKey && (
                    <a
                      href={`/api/orders/${order.id}/proof`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-teal-200/80 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-emerald-100/80"
                    >
                      Abrir archivo ↗
                    </a>
                  )}
                </div>
                {order.proofReference && (
                  <p className="mt-1 font-mono text-xs font-semibold text-slate-800">
                    Ref: {order.proofReference}
                  </p>
                )}
                {order.proofFileKey &&
                  /\.(png|jpe?g|webp)$/i.test(order.proofFileKey) && (
                    <a
                      href={`/api/orders/${order.id}/proof`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 block overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50 transition hover:opacity-95"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/orders/${order.id}/proof`}
                        alt={`Comprobante ${order.orderNumber}`}
                        className="max-h-56 w-full object-contain"
                      />
                    </a>
                  )}
              </div>
            )}
          </div>

          {/* Physical Shipping Address & Tracking Controls */}
          {(order.shippingAddress || order.shippingStatus) && (
            <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Envío físico {order.quantity && order.quantity > 1 ? `(×${order.quantity})` : ""}
                </p>
                {order.shippingCents !== undefined && order.shippingCents > 0 && (
                  <span className="text-xs font-semibold text-slate-600">
                    Envío: {formatMoney(order.shippingCents, order.currency)}
                  </span>
                )}
              </div>
              {order.shippingAddress && (
                <div className="space-y-0.5 text-xs text-slate-700">
                  {order.shippingAddress.fullName && (
                    <p className="font-semibold text-slate-900">
                      {order.shippingAddress.fullName}
                    </p>
                  )}
                  {order.shippingAddress.phone && (
                    <p>WhatsApp / Tel: <strong>{order.shippingAddress.phone}</strong></p>
                  )}
                  {order.shippingAddress.addressLine1 && (
                    <p>{order.shippingAddress.addressLine1}</p>
                  )}
                  {order.shippingAddress.city && (
                    <p>{order.shippingAddress.city}</p>
                  )}
                  {order.shippingAddress.notes && (
                    <p className="text-slate-500">Ref: {order.shippingAddress.notes}</p>
                  )}
                  {(() => {
                    const buyerWaUrl = buildWhatsAppUrl(
                      order.shippingAddress?.phone,
                      buildMerchantToBuyerWhatsAppMessage({
                        storeName: props.storeName || "nuestra tienda",
                        customerName:
                          order.shippingAddress?.fullName || order.customerName,
                        orderNumber: order.orderNumber,
                        status: order.status,
                        shippingStatus: shipStatus,
                        trackingCarrier: carrier.trim() || null,
                        trackingNumber: tracking.trim() || null,
                      }),
                    );
                    if (!buyerWaUrl) return null;
                    return (
                      <a
                        href={buyerWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-[#1fb858]"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        Avisar al cliente por WhatsApp ↗
                      </a>
                    );
                  })()}
                </div>
              )}

              <div className="space-y-2 border-t border-slate-200/80 pt-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ["pending", "Por empacar"],
                      ["shipped", "Enviado"],
                      ["delivered", "Entregado"],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setShipStatus(val)}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                        shipStatus === val
                          ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={carrier}
                    onChange={(e) => setCarrier(e.target.value)}
                    placeholder="Paquetería (ej. Cargo Expreso)"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={tracking}
                    onChange={(e) => setTracking(e.target.value)}
                    placeholder="No. de guía"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingShip}
                  onClick={async () => {
                    setSavingShip(true);
                    setShipNotice("");
                    try {
                      const res = await fetch(
                        `/api/orders/${encodeURIComponent(order.id)}/shipping`,
                        {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            shippingStatus: shipStatus,
                            trackingCarrier: carrier || null,
                            trackingNumber: tracking || null,
                            notifyBuyer: true,
                          }),
                        },
                      );
                      const data = (await res.json()) as {
                        ok?: boolean;
                        emailSent?: boolean;
                        error?: string;
                      };
                      if (!res.ok) {
                        setShipNotice(data.error || "No se pudo guardar.");
                        return;
                      }
                      setShipNotice(
                        data.emailSent
                          ? "✓ Envío actualizado y correo enviado al cliente."
                          : "✓ Estado de envío actualizado.",
                      );
                      props.onShippingUpdated?.();
                    } finally {
                      setSavingShip(false);
                    }
                  }}
                  className="btn-primary w-full rounded-lg py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingShip ? "Guardando..." : "Guardar estado de envío"}
                </button>
                {shipNotice && (
                  <p className="text-[11px] font-medium text-emerald-700">
                    {shipNotice}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Attached License */}
          {order.license && (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Licencia vinculada
                </p>
                <CopyLicenseButton
                  value={order.license.licenseKey}
                  label="Copiar"
                />
              </div>
              <p className="mt-1.5 break-all font-mono text-xs font-bold text-emerald-950">
                {order.license.licenseKey}
              </p>
              <p className="mt-1.5 text-xs text-emerald-800">
                Estado: <strong>{order.license.status}</strong> · Asientos:{" "}
                <strong>
                  {order.license.seatLimit === null
                    ? "Ilimitados"
                    : order.license.seatLimit}
                </strong>
                {order.license.expiresAt
                  ? ` · Vence: ${order.license.expiresAt.slice(0, 10)}`
                  : " · Vitalicia"}
              </p>
            </div>
          )}
        </div>

        {/* Footer Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
          <Link
            href={`/order/${order.id}`}
            target="_blank"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Abrir recibo ↗
          </Link>
          <div className="flex items-center gap-2">
            {order.status === "awaiting_verification" && (
              <>
                {props.onRejectManual && (
                  <button
                    type="button"
                    onClick={() => props.onRejectManual?.(order.id)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    Rechazar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => props.onApproveManual(order.id)}
                  className="btn-primary rounded-lg px-3.5 py-2 text-xs font-semibold text-white"
                >
                  Aprobar pago
                </button>
              </>
            )}
            {order.status === "paid" && (
              <button
                type="button"
                onClick={() => props.onRefund(order.id)}
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                Reembolsar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
