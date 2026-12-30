"use client";

import { useMemo, useState } from "react";
import { formatMoney } from "@/lib/pricing";

export interface CrmCustomerRow {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  paidOrdersCount: number;
  licensesCount: number;
  activeSubscriptionsCount: number;
  totalSpentCents: number;
  currency: string;
  marketingOptIn: boolean;
  lastOrderAt: string | null;
}

export function CustomersPanel(props: {
  customers: CrmCustomerRow[];
  defaultCurrency: string;
  locale?: "es" | "en";
}) {
  const isEs = props.locale !== "en";
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "buyers" | "optin">("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return props.customers.filter((c) => {
      if (filter === "buyers" && c.paidOrdersCount === 0) return false;
      if (filter === "optin" && !c.marketingOptIn) return false;
      if (!q) return true;
      return (
        c.email.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
      );
    });
  }, [props.customers, search, filter]);

  function exportCsv() {
    const headers = [
      "Correo",
      "Nombre",
      "Ordenes pagadas",
      "Licencias",
      "Suscripciones activas",
      "Total gastado",
      "Moneda",
      "Opt-in marketing",
      "Ultima compra",
    ];
    const escape = (v: string | number) => {
      const s = String(v).replace(/"/g, '""');
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return `"${safe}"`;
    };
    const rows = filtered.map((c) =>
      [
        c.email,
        c.name || "",
        c.paidOrdersCount,
        c.licensesCount,
        c.activeSubscriptionsCount,
        (c.totalSpentCents / 100).toFixed(2),
        c.currency,
        c.marketingOptIn ? "Si" : "No",
        c.lastOrderAt ? c.lastOrderAt.slice(0, 10) : "",
      ]
        .map(escape)
        .join(","),
    );
    const csv = `\uFEFF${[headers.map(escape).join(","), ...rows].join("\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clientes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isEs ? `Clientes (${filtered.length})` : `Customers (${filtered.length})`}
          </h2>
          <p className="text-xs text-slate-500">
            {isEs
              ? "Historial de compradores, LTV, licencias y suscripciones de esta tienda."
              : "Buyer history, LTV, licenses, and subscriptions for this store."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isEs ? "Buscar correo o nombre..." : "Search email or name..."}
            className="w-52 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
          />
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
            {(
              [
                ["all", isEs ? "Todos" : "All"],
                ["buyers", isEs ? "Compradores" : "Buyers"],
                ["optin", "Opt-in"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  filter === id
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {isEs ? "↓ Exportar CSV" : "↓ Export CSV"}
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          {isEs
            ? "No hay clientes que coincidan con este filtro."
            : "No customers match this filter."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="pb-2.5 pr-4">{isEs ? "Cliente" : "Customer"}</th>
                <th className="pb-2.5 pr-4">{isEs ? "Órdenes" : "Orders"}</th>
                <th className="pb-2.5 pr-4">{isEs ? "Licencias" : "Licenses"}</th>
                <th className="pb-2.5 pr-4">{isEs ? "Suscripciones" : "Subscriptions"}</th>
                <th className="pb-2.5 pr-4">Total (LTV)</th>
                <th className="pb-2.5">{isEs ? "Última compra" : "Last order"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-slate-900">{c.email}</p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      {c.name && <span>{c.name}</span>}
                      {c.marketingOptIn && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Opt-in
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-4 tabular-nums font-medium text-slate-700">
                    {c.paidOrdersCount}
                  </td>
                  <td className="py-3 pr-4 tabular-nums text-slate-700">
                    {c.licensesCount}
                  </td>
                  <td className="py-3 pr-4 tabular-nums text-slate-700">
                    {c.activeSubscriptionsCount}
                  </td>
                  <td className="py-3 pr-4 tabular-nums font-bold text-slate-900">
                    {formatMoney(
                      c.totalSpentCents,
                      c.currency || props.defaultCurrency,
                    )}
                  </td>
                  <td className="py-3 text-xs text-slate-500">
                    {c.lastOrderAt ? c.lastOrderAt.slice(0, 10) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
