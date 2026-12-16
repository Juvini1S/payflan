"use client";

import { useEffect } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/pricing";
import { CopyLicenseButton } from "./CopyLicenseButton";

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
  currency: string;
  proofReference: string | null;
  createdAt: string;
  productName?: string;
  isRenewal?: boolean;
  license?: {
    licenseKey: string;
    status: string;
    seatLimit: number | null;
    expiresAt: string | null;
  } | null;
}

export function OrderDetailDrawer(props: {
  order: DrawerOrderData | null;
  onClose: () => void;
  onApproveManual: (orderId: string) => void;
  onRefund: (orderId: string) => void;
}) {
  const order = props.order;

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
              Total de la orden
            </p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-950">
              {formatMoney(order.totalCents, order.currency)}
            </p>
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
            {order.proofReference && (
              <div className="border-t border-slate-100 pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Comprobante bancario
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-slate-800">
                  {order.proofReference}
                </p>
              </div>
            )}
          </div>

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
              <button
                type="button"
                onClick={() => props.onApproveManual(order.id)}
                className="btn-primary rounded-lg px-3.5 py-2 text-xs font-semibold text-white"
              >
                Aprobar pago
              </button>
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
