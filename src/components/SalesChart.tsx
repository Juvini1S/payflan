"use client";

import { useMemo, useState } from "react";
import type { AppLocale } from "@/lib/i18n";
import { formatMoney } from "@/lib/pricing";

export interface ChartOrderItem {
  id: string;
  productId?: string;
  status: string;
  gatewayProvider: string;
  totalCents: number;
  refundedCents: number;
  currency: string;
  createdAt: string;
}

export interface ChartProductOption {
  id: string;
  name: string;
}

type RangeOption = "7d" | "14d" | "30d" | "90d" | "all";
type ChartType = "line" | "bar";
type MetricType = "revenue" | "orders";
type CurveMode = "cumulative" | "daily";

function FilterDropdown<T extends string>(props: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  openKey: string | null;
  myKey: string;
  setOpenKey: (key: string | null) => void;
}) {
  const isOpen = props.openKey === props.myKey;
  const activeOption = props.options.find((o) => o.value === props.value);

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={props.label}
        onClick={() => props.setOpenKey(isOpen ? null : props.myKey)}
        className={`inline-flex max-w-[210px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:text-[13px] ${
          isOpen
            ? "bg-emerald-50/90 text-emerald-900 ring-1 ring-emerald-200/80"
            : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-900"
        }`}
      >
        <span className="truncate">{activeOption?.label ?? props.label}</span>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
            isOpen ? "rotate-180 text-teal-600" : ""
          }`}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 8l4 4 4-4" />
        </svg>
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => props.setOpenKey(null)}
          />
          <div className="absolute left-0 top-full z-30 mt-1.5 min-w-[200px] max-w-[260px] rounded-xl border border-slate-200/90 bg-white p-1 shadow-[0_10px_30px_rgba(15,23,42,0.10)]">
            {props.options.map((opt) => {
              const selected = opt.value === props.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    props.onChange(opt.value);
                    props.setOpenKey(null);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                    selected
                      ? "bg-emerald-50 font-semibold text-emerald-900"
                      : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {selected && (
                    <span className="shrink-0 text-emerald-600">✓</span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export function SalesChart(props: {
  locale?: AppLocale;
  storeId: string;
  brandColor: string;
  defaultCurrency: string;
  orders: ChartOrderItem[];
  products?: ChartProductOption[];
}) {
  const isEs = (props.locale ?? "en") === "es";
  const [range, setRange] = useState<RangeOption>("30d");
  const [chartType, setChartType] = useState<ChartType>("line");
  const [metric, setMetric] = useState<MetricType>("revenue");
  const [curveMode, setCurveMode] = useState<CurveMode>("cumulative");
  const [selectedProductId, setSelectedProductId] = useState<string>("all");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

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

  const {
    buckets,
    totalRevenueCents,
    totalOrdersCount,
    prevTotalRevenueCents,
    prevTotalOrdersCount,
    hasPreviousPeriod,
    rangeLabel,
    byGateway,
  } = useMemo(() => {
    const now = new Date();
    const todayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    );
    const dayMs = 24 * 60 * 60 * 1000;
    const daysCount =
      range === "7d"
        ? 7
        : range === "14d"
          ? 14
          : range === "30d"
            ? 30
            : range === "90d"
              ? 90
              : null;

    const matchingBase = paidOrders.filter((o) => {
      if (metric === "revenue" && o.currency.toUpperCase() !== activeCurrency) {
        return false;
      }
      if (selectedProductId !== "all" && o.productId !== selectedProductId) {
        return false;
      }
      return true;
    });

    const currentStartMs = daysCount ? todayUtc - (daysCount - 1) * dayMs : 0;
    const prevStartMs = daysCount ? currentStartMs - daysCount * dayMs : 0;

    type BucketRow = {
      key: string;
      label: string;
      revenueCents: number;
      ordersCount: number;
      prevRevenueCents: number;
      prevOrdersCount: number;
      cumRevenueCents: number;
      cumOrdersCount: number;
      prevCumRevenueCents: number;
      prevCumOrdersCount: number;
    };

    const dayMap = new Map<string, BucketRow>();
    const orderedKeys: string[] = [];

    if (daysCount) {
      for (let i = daysCount - 1; i >= 0; i -= 1) {
        const d = new Date(todayUtc - i * dayMs);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString(isEs ? "es" : "en", {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        });
        orderedKeys.push(key);
        dayMap.set(key, {
          key,
          label,
          revenueCents: 0,
          ordersCount: 0,
          prevRevenueCents: 0,
          prevOrdersCount: 0,
          cumRevenueCents: 0,
          cumOrdersCount: 0,
          prevCumRevenueCents: 0,
          prevCumOrdersCount: 0,
        });
      }
    }

    const gwTotals = new Map<string, { count: number; cents: number }>();
    let sumCents = 0;
    let sumOrders = 0;
    let prevSumCents = 0;
    let prevSumOrders = 0;

    for (const o of matchingBase) {
      const ts = Date.parse(o.createdAt);
      if (!Number.isFinite(ts)) continue;
      const net = Math.max(0, o.totalCents - o.refundedCents);

      if (!daysCount || ts >= currentStartMs) {
        sumCents += net;
        sumOrders += 1;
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
              : d.toLocaleDateString(isEs ? "es" : "en", {
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                }),
            revenueCents: net,
            ordersCount: 1,
            prevRevenueCents: 0,
            prevOrdersCount: 0,
            cumRevenueCents: 0,
            cumOrdersCount: 0,
            prevCumRevenueCents: 0,
            prevCumOrdersCount: 0,
          });
        }

        const prevGw = gwTotals.get(o.gatewayProvider) ?? {
          count: 0,
          cents: 0,
        };
        prevGw.count += 1;
        prevGw.cents += net;
        gwTotals.set(o.gatewayProvider, prevGw);
      } else if (daysCount && ts >= prevStartMs && ts < currentStartMs) {
        prevSumCents += net;
        prevSumOrders += 1;
        const offsetDays = Math.floor((ts - prevStartMs) / dayMs);
        const mappedKey =
          orderedKeys[Math.max(0, Math.min(orderedKeys.length - 1, offsetDays))];
        const mappedBucket = mappedKey ? dayMap.get(mappedKey) : undefined;
        if (mappedBucket) {
          mappedBucket.prevRevenueCents += net;
          mappedBucket.prevOrdersCount += 1;
        }
      }
    }

    const sortedBuckets = Array.from(dayMap.values()).sort((a, b) =>
      a.key.localeCompare(b.key),
    );

    let runCurRev = 0;
    let runCurOrd = 0;
    let runPrevRev = 0;
    let runPrevOrd = 0;
    for (const b of sortedBuckets) {
      runCurRev += b.revenueCents;
      runCurOrd += b.ordersCount;
      runPrevRev += b.prevRevenueCents;
      runPrevOrd += b.prevOrdersCount;
      b.cumRevenueCents = runCurRev;
      b.cumOrdersCount = runCurOrd;
      b.prevCumRevenueCents = runPrevRev;
      b.prevCumOrdersCount = runPrevOrd;
    }

    const gatewayList = Array.from(gwTotals.entries())
      .map(([provider, stats]) => ({ provider, ...stats }))
      .sort((a, b) => b.cents - a.cents);

    const firstLabel = sortedBuckets[0]?.label ?? "";
    const lastLabel = sortedBuckets[sortedBuckets.length - 1]?.label ?? "";
    const spanLabel =
      firstLabel && lastLabel && firstLabel !== lastLabel
        ? `${firstLabel} — ${lastLabel}`
        : firstLabel || (isEs ? "Todo el historial" : "All time");

    return {
      buckets: sortedBuckets,
      totalRevenueCents: sumCents,
      totalOrdersCount: sumOrders,
      prevTotalRevenueCents: prevSumCents,
      prevTotalOrdersCount: prevSumOrders,
      hasPreviousPeriod: Boolean(daysCount),
      rangeLabel: spanLabel,
      byGateway: gatewayList,
    };
  }, [paidOrders, range, metric, activeCurrency, selectedProductId, isEs]);

  const currentHeroVal =
    metric === "revenue" ? totalRevenueCents : totalOrdersCount;
  const previousHeroVal =
    metric === "revenue" ? prevTotalRevenueCents : prevTotalOrdersCount;

  const deltaPct = useMemo(() => {
    if (!hasPreviousPeriod) return null;
    if (previousHeroVal === 0 && currentHeroVal === 0) return 0;
    if (previousHeroVal === 0) return 100;
    return Math.round(((currentHeroVal - previousHeroVal) / previousHeroVal) * 100);
  }, [hasPreviousPeriod, currentHeroVal, previousHeroVal]);

  const getCurVal = (b: (typeof buckets)[number]) => {
    if (chartType === "line" && curveMode === "cumulative") {
      return metric === "revenue" ? b.cumRevenueCents : b.cumOrdersCount;
    }
    return metric === "revenue" ? b.revenueCents : b.ordersCount;
  };

  const getPrevVal = (b: (typeof buckets)[number]) => {
    if (chartType === "line" && curveMode === "cumulative") {
      return metric === "revenue" ? b.prevCumRevenueCents : b.prevCumOrdersCount;
    }
    return metric === "revenue" ? b.prevRevenueCents : b.prevOrdersCount;
  };

  const maxVal = Math.max(
    1,
    ...buckets.map((b) => Math.max(getCurVal(b), hasPreviousPeriod ? getPrevVal(b) : 0)),
  );

  const svgWidth = 760;
  const svgHeight = 220;
  const padX = 14;
  const padY = 18;
  const innerW = svgWidth - padX * 2;
  const innerH = svgHeight - padY * 2;

  const points = buckets.map((b, i) => {
    const val = getCurVal(b);
    const prevVal = getPrevVal(b);
    const x =
      buckets.length <= 1
        ? padX + innerW / 2
        : padX + (i / (buckets.length - 1)) * innerW;
    const y = padY + innerH - (val / maxVal) * innerH;
    const prevY = padY + innerH - (prevVal / maxVal) * innerH;
    return { x, y, prevY, val, prevVal, bucket: b };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const prevLinePath = points
    .map(
      (p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.prevY.toFixed(1)}`,
    )
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : "";

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const verticalGuideCount = 6;
  const gradId = `payGrad-${props.storeId.slice(0, 8)}`;

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* Top inline filter bar (custom dropdown popovers — zero native OS select) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center gap-1 text-xs sm:text-[13px]">
          <FilterDropdown
            label={isEs ? "Métrica" : "Metric"}
            myKey="metric"
            openKey={openDropdown}
            setOpenKey={setOpenDropdown}
            value={metric}
            onChange={setMetric}
            options={[
              {
                value: "revenue",
                label: isEs
                  ? `Todos los ingresos (${activeCurrency})`
                  : `All revenue (${activeCurrency})`,
              },
              {
                value: "orders",
                label: isEs ? "Órdenes pagadas" : "Paid orders",
              },
            ]}
          />

          <span className="text-slate-200">|</span>

          <FilterDropdown
            label={isEs ? "Periodo" : "Period"}
            myKey="range"
            openKey={openDropdown}
            setOpenKey={setOpenDropdown}
            value={range}
            onChange={setRange}
            options={[
              { value: "7d", label: isEs ? "Últimos 7 días" : "Last 7 days" },
              { value: "14d", label: isEs ? "Últimos 14 días" : "Last 14 days" },
              { value: "30d", label: isEs ? "Últimos 30 días" : "Last 30 days" },
              { value: "90d", label: isEs ? "Últimos 90 días" : "Last 90 days" },
              { value: "all", label: isEs ? "Todo el historial" : "All time" },
            ]}
          />

          {props.products && props.products.length > 0 && (
            <>
              <span className="text-slate-200">|</span>
              <FilterDropdown
                label={isEs ? "Producto" : "Product"}
                myKey="product"
                openKey={openDropdown}
                setOpenKey={setOpenDropdown}
                value={selectedProductId}
                onChange={setSelectedProductId}
                options={[
                  {
                    value: "all",
                    label: isEs ? "Todos los productos" : "All products",
                  },
                  ...props.products.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
            </>
          )}

          {metric === "revenue" && currencies.length > 1 && (
            <>
              <span className="text-slate-200">|</span>
              <FilterDropdown
                label={isEs ? "Moneda" : "Currency"}
                myKey="currency"
                openKey={openDropdown}
                setOpenKey={setOpenDropdown}
                value={activeCurrency}
                onChange={setSelectedCurrency}
                options={currencies.map((c) => ({ value: c, label: c }))}
              />
            </>
          )}
        </div>

        {/* Right legend + view toggles */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="hidden items-center gap-3 text-slate-500 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              {isEs ? "Periodo actual" : "Current period"}
            </span>
            {hasPreviousPeriod && chartType === "line" && (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-4 border-t-2 border-dashed border-slate-400" />
                {isEs ? "Periodo anterior" : "Previous period"}
              </span>
            )}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200/80 bg-slate-50 p-0.5 font-medium">
            {(
              [
                ["line", isEs ? "Línea" : "Line"],
                ["bar", isEs ? "Barras" : "Bars"],
              ] as const
            ).map(([t, lbl]) => (
              <button
                key={t}
                type="button"
                onClick={() => setChartType(t)}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  chartType === t
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {chartType === "line" && (
            <div className="inline-flex rounded-lg border border-slate-200/80 bg-slate-50 p-0.5 font-medium">
              {(
                [
                  ["cumulative", isEs ? "Acumulado" : "Cumulative"],
                  ["daily", isEs ? "Diario" : "Daily"],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCurveMode(m)}
                  className={`rounded-md px-2 py-1 transition-colors ${
                    curveMode === m
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hero Metric Header */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-4xl">
              {metric === "revenue"
                ? formatMoney(totalRevenueCents, activeCurrency)
                : `${totalOrdersCount} ${isEs ? "órdenes" : "orders"}`}
            </p>
            {deltaPct !== null && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  deltaPct >= 0
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
                    : "bg-rose-50 text-rose-600 ring-1 ring-rose-200/80"
                }`}
              >
                {deltaPct >= 0 ? "↑" : "↓"} {Math.abs(deltaPct)}%
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {hasPreviousPeriod ? (
              <>
                vs.{" "}
                <span className="font-medium text-slate-600">
                  {metric === "revenue"
                    ? formatMoney(prevTotalRevenueCents, activeCurrency)
                    : `${prevTotalOrdersCount} ${isEs ? "órdenes" : "orders"}`}
                </span>{" "}
                {isEs ? "periodo anterior" : "previous period"} ·{" "}
                <span className="text-slate-400">{rangeLabel}</span>
              </>
            ) : (
              <span>
                {totalOrdersCount} {isEs ? "ventas pagadas" : "paid orders"} · {rangeLabel}
              </span>
            )}
          </p>
        </div>

        {/* Live hover readout */}
        <div className="min-h-[24px] text-right text-xs">
          {hovered ? (
            <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3 py-1.5 text-slate-700">
              <span className="font-semibold text-emerald-900">
                {hovered.bucket.label}
              </span>
              <span className="font-bold text-slate-900">
                {metric === "revenue"
                  ? formatMoney(hovered.val, activeCurrency)
                  : `${hovered.val} ord.`}
              </span>
              {hasPreviousPeriod && chartType === "line" && (
                <span className="text-slate-500">
                  ({isEs ? "ant." : "prev"}:{" "}
                  {metric === "revenue"
                    ? formatMoney(hovered.prevVal, activeCurrency)
                    : hovered.prevVal}
                  )
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400">
              {isEs
                ? "Pasa el cursor sobre la gráfica para inspeccionar"
                : "Hover over the chart to inspect"}
            </span>
          )}
        </div>
      </div>

      {/* Chart Canvas */}
      {buckets.length === 0 ? (
        <div className="mt-6 flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-sm text-slate-400">
          {isEs
            ? "Sin ventas pagadas en este periodo."
            : "No paid orders in this period."}
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="h-56 w-full select-none"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id={`${gradId}-line`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#059669" />
                <stop offset="55%" stopColor="#10b981" />
                <stop offset="100%" stopColor="#34d399" />
              </linearGradient>
              <linearGradient id={`${gradId}-area`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.18" />
                <stop offset="70%" stopColor="#10b981" stopOpacity="0.04" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
              </linearGradient>
              <linearGradient id={`${gradId}-bar`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" />
                <stop offset="100%" stopColor="#059669" />
              </linearGradient>
            </defs>

            {/* Clean vertical dashed guides (matching reference screenshot) */}
            {Array.from({ length: verticalGuideCount }).map((_, i) => {
              const x =
                padX + (i / Math.max(1, verticalGuideCount - 1)) * innerW;
              return (
                <line
                  key={i}
                  x1={x}
                  x2={x}
                  y1={padY}
                  y2={padY + innerH}
                  className="stroke-slate-200 dark:stroke-slate-700/60"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
              );
            })}

            {/* Subtle baseline */}
            <line
              x1={padX}
              x2={svgWidth - padX}
              y1={padY + innerH}
              y2={padY + innerH}
              className="stroke-slate-200 dark:stroke-slate-700/60"
              strokeWidth="1"
            />

            {chartType === "line" ? (
              <>
                <path d={areaPath} fill={`url(#${gradId}-area)`} />

                {/* Previous period dashed comparison line */}
                {hasPreviousPeriod && (
                  <path
                    d={prevLinePath}
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="2"
                    strokeDasharray="5 5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Current period emerald-to-blue line */}
                <path
                  d={linePath}
                  fill="none"
                  stroke={`url(#${gradId}-line)`}
                  strokeWidth="2.6"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />

                {/* Hover vertical highlight line */}
                {hovered && (
                  <line
                    x1={hovered.x}
                    x2={hovered.x}
                    y1={padY}
                    y2={padY + innerH}
                    stroke="#10b981"
                    strokeOpacity="0.4"
                    strokeWidth="1.5"
                  />
                )}

                {/* Wide invisible hover hit-targets + active dot */}
                {points.map((p, idx) => {
                  const slotW = innerW / Math.max(1, points.length);
                  return (
                    <g key={p.bucket.key}>
                      <rect
                        x={Math.max(padX, p.x - slotW / 2)}
                        y={padY}
                        width={Math.max(12, slotW)}
                        height={innerH}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                      />
                      {hoveredIdx === idx && (
                        <>
                          {hasPreviousPeriod && (
                            <circle
                              cx={p.x}
                              cy={p.prevY}
                              r={4}
                              fill="#ffffff"
                              stroke="#94a3b8"
                              strokeWidth="2"
                            />
                          )}
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={5.5}
                            fill="#10b981"
                            stroke="#ffffff"
                            strokeWidth="2.5"
                          />
                        </>
                      )}
                    </g>
                  );
                })}
              </>
            ) : (
              buckets.map((b, idx) => {
                const val = getCurVal(b);
                const slotW = innerW / Math.max(1, buckets.length);
                const barW = Math.max(5, Math.min(28, slotW * 0.64));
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
                    rx={4}
                    fill={val > 0 ? `url(#${gradId}-bar)` : "#e2e8f0"}
                    fillOpacity={hoveredIdx === idx ? 1 : val > 0 ? 0.85 : 0.6}
                    className="cursor-pointer transition-opacity"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                );
              })
            )}
          </svg>

          <div className="mt-1.5 flex justify-between px-3 text-[11px] font-medium text-slate-400">
            <span>{buckets[0]?.label}</span>
            {buckets.length > 4 && (
              <span>{buckets[Math.floor(buckets.length / 2)]?.label}</span>
            )}
            <span>{buckets[buckets.length - 1]?.label}</span>
          </div>
        </div>
      )}

      {/* Gateway breakdown bars */}
      {byGateway.length > 0 && (
        <div className="mt-6 border-t border-slate-100 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isEs ? "Desglose por pasarela" : "Breakdown by gateway"}
          </p>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {byGateway.map((g) => {
              const pct =
                totalRevenueCents > 0
                  ? Math.round((g.cents / totalRevenueCents) * 100)
                  : Math.round((g.count / Math.max(1, totalOrdersCount)) * 100);
              return (
                <div
                  key={g.provider}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold capitalize text-slate-700">
                      {g.provider.replace(/_/g, " ")}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatMoney(g.cents, activeCurrency)} · {g.count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${Math.max(4, pct)}%` }}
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
