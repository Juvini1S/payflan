"use client";

import { useMemo, useState } from "react";
import { formatMoney } from "@/lib/pricing";

export interface ChartOrderItem {
  id: string;
  status: string;
  gatewayProvider: string;
  totalCents: number;
  refundedCents: number;
  currency: string;
  createdAt: string;
}

type RangeOption = "7d" | "30d" | "90d" | "all";
type ChartType = "bar" | "area";
type MetricType = "revenue" | "orders";

export function SalesChart(props: {
  storeId: string;
  brandColor: string;
  defaultCurrency: string;
  orders: ChartOrderItem[];
}) {
  const [range, setRange] = useState<RangeOption>("30d");
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [metric, setMetric] = useState<MetricType>("revenue");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const paidOrders = useMemo(
    () => props.orders.filter((o) => o.status === "paid"),
    [props.orders],
  );

  const currencies = useMemo(() => {
    const set = new Set<string>([props.defaultCurrency.toUpperCase()]);
    for (const o of paidOrders) set.add(o.currency.toUpperCase());
    return Array.from(set);
  }, [paidOrders, props.defaultCurrency]);

  const [selectedCurrency, setSelectedCurrency] = useState(
    props.defaultCurrency.toUpperCase(),
  );

  const activeCurrency = currencies.includes(selectedCurrency)
    ? selectedCurrency
    : currencies[0] || props.defaultCurrency.toUpperCase();

  const { buckets, totalRevenueCents, totalOrdersCount, byGateway } =
    useMemo(() => {
      const now = new Date();
      const daysCount =
        range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : null;
      const cutoffMs = daysCount
        ? Date.now() - daysCount * 24 * 60 * 60 * 1000
        : 0;

      const filtered = paidOrders.filter((o) => {
        if (metric === "revenue" && o.currency.toUpperCase() !== activeCurrency) {
          return false;
        }
        const ts = Date.parse(o.createdAt);
        if (!Number.isFinite(ts)) return false;
        return ts >= cutoffMs;
      });

      const dayMap = new Map<
        string,
        { key: string; label: string; revenueCents: number; ordersCount: number }
      >();

      if (daysCount) {
        for (let i = daysCount - 1; i >= 0; i -= 1) {
          const d = new Date(now);
          d.setUTCDate(d.getUTCDate() - i);
          const key = d.toISOString().slice(0, 10);
          const label = d.toLocaleDateString("es", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          });
          dayMap.set(key, { key, label, revenueCents: 0, ordersCount: 0 });
        }
      }

      const gwTotals = new Map<string, { count: number; cents: number }>();
      let sumCents = 0;

      for (const o of filtered) {
        const net = Math.max(0, o.totalCents - o.refundedCents);
        sumCents += net;
        const key = o.createdAt.slice(0, 10);
        const existing = dayMap.get(key);
        if (existing) {
          existing.revenueCents += net;
          existing.ordersCount += 1;
        } else {
          const d = new Date(o.createdAt);
          dayMap.set(key, {
            key,
            label: Number.isNaN(d.getTime())
              ? key
              : d.toLocaleDateString("es", {
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }),
            revenueCents: net,
            ordersCount: 1,
          });
        }

        const prevGw = gwTotals.get(o.gatewayProvider) ?? {
          count: 0,
          cents: 0,
        };
        prevGw.count += 1;
        prevGw.cents += net;
        gwTotals.set(o.gatewayProvider, prevGw);
      }

      const sortedBuckets = Array.from(dayMap.values()).sort((a, b) =>
        a.key.localeCompare(b.key),
      );
      const gatewayList = Array.from(gwTotals.entries())
        .map(([provider, stats]) => ({ provider, ...stats }))
        .sort((a, b) => b.cents - a.cents);

      return {
        buckets: sortedBuckets,
        totalRevenueCents: sumCents,
        totalOrdersCount: filtered.length,
        byGateway: gatewayList,
      };
    }, [paidOrders, range, metric, activeCurrency]);

  const maxVal = Math.max(
    1,
    ...buckets.map((b) =>
      metric === "revenue" ? b.revenueCents : b.ordersCount,
    ),
  );

  const svgWidth = 640;
  const svgHeight = 190;
  const padX = 12;
  const padY = 14;
  const innerW = svgWidth - padX * 2;
  const innerH = svgHeight - padY * 2;

  const points = buckets.map((b, i) => {
    const val = metric === "revenue" ? b.revenueCents : b.ordersCount;
    const x =
      buckets.length <= 1
        ? padX + innerW / 2
        : padX + (i / (buckets.length - 1)) * innerW;
    const y = padY + innerH - (val / maxVal) * innerH;
    return { x, y, val, bucket: b };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : "";

  const accent = props.brandColor || "#0f766e";
  const hovered = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Gráfica de ventas ({metric === "revenue" ? activeCurrency : "Órdenes"})
          </h2>
          <p className="text-xs text-slate-500">
            {metric === "revenue"
              ? `Total en periodo: ${formatMoney(totalRevenueCents, activeCurrency)} (${totalOrdersCount} ventas)`
              : `Total en periodo: ${totalOrdersCount} órdenes pagadas`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Metric */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 font-semibold">
            {(
              [
                ["revenue", "Ingresos"],
                ["orders", "Órdenes"],
              ] as const
            ).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                className={`rounded-md px-2.5 py-1 ${
                  metric === m
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Chart Type */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 font-semibold">
            {(
              [
                ["bar", "Barras"],
                ["area", "Área"],
              ] as const
            ).map(([t, lbl]) => (
              <button
                key={t}
                type="button"
                onClick={() => setChartType(t)}
                className={`rounded-md px-2.5 py-1 ${
                  chartType === t
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Range */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 font-semibold">
            {(
              [
                ["7d", "7d"],
                ["30d", "30d"],
                ["90d", "90d"],
                ["all", "Todo"],
              ] as const
            ).map(([r, lbl]) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-md px-2 py-1 ${
                  range === r
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Currency filter */}
          {metric === "revenue" && currencies.length > 1 && (
            <select
              value={activeCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700"
            >
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Hover readout */}
      <div className="mt-3 h-5 text-xs text-slate-600">
        {hovered ? (
          <span>
            <strong>{hovered.label}</strong> ({hovered.key}):{" "}
            <strong className="text-slate-900">
              {formatMoney(hovered.revenueCents, activeCurrency)}
            </strong>{" "}
            · {hovered.ordersCount} orden(es)
          </span>
        ) : (
          <span className="text-slate-400">
            Pasa el cursor sobre la gráfica para ver el detalle por día.
          </span>
        )}
      </div>

      {/* Chart Canvas */}
      {buckets.length === 0 ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-400">
          Sin ventas pagadas en este periodo.
        </div>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="h-48 w-full"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {/* Subtle horizontal gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padY + innerH * (1 - ratio);
              return (
                <line
                  key={ratio}
                  x1={padX}
                  x2={svgWidth - padX}
                  y1={y}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              );
            })}

            {chartType === "area" ? (
              <>
                <path d={areaPath} fill={accent} fillOpacity="0.16" />
                <path
                  d={linePath}
                  fill="none"
                  stroke={accent}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {points.map((p, idx) => (
                  <circle
                    key={p.bucket.key}
                    cx={p.x}
                    cy={p.y}
                    r={hoveredIdx === idx ? 5 : p.val > 0 ? 3 : 2}
                    fill={hoveredIdx === idx ? accent : "#ffffff"}
                    stroke={accent}
                    strokeWidth="2"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                ))}
              </>
            ) : (
              buckets.map((b, idx) => {
                const val = metric === "revenue" ? b.revenueCents : b.ordersCount;
                const slotW = innerW / Math.max(1, buckets.length);
                const barW = Math.max(4, Math.min(28, slotW * 0.68));
                const barH = val > 0 ? Math.max(4, (val / maxVal) * innerH) : 2;
                const x = padX + idx * slotW + (slotW - barW) / 2;
                const y = padY + innerH - barH;
                return (
                  <rect
                    key={b.key}
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={3}
                    fill={val > 0 ? accent : "#e2e8f0"}
                    fillOpacity={hoveredIdx === idx ? 1 : val > 0 ? 0.82 : 0.6}
                    className="cursor-pointer transition-opacity"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                );
              })
            )}
          </svg>
          <div className="mt-1 flex justify-between px-3 text-[11px] text-slate-400">
            <span>{buckets[0]?.label}</span>
            {buckets.length > 2 && (
              <span>{buckets[Math.floor(buckets.length / 2)]?.label}</span>
            )}
            <span>{buckets[buckets.length - 1]?.label}</span>
          </div>
        </div>
      )}

      {/* Gateway breakdown bars */}
      {byGateway.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Desglose por pasarela
          </p>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            {byGateway.map((g) => {
              const pct =
                totalRevenueCents > 0
                  ? Math.round((g.cents / totalRevenueCents) * 100)
                  : Math.round((g.count / Math.max(1, totalOrdersCount)) * 100);
              return (
                <div
                  key={g.provider}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold capitalize text-slate-800">
                      {g.provider.replace(/_/g, " ")}
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatMoney(g.cents, activeCurrency)} · {g.count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(4, pct)}%`,
                        backgroundColor: accent,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
